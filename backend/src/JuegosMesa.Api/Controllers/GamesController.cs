using System.Globalization;
using System.Text;
using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/games")]
public sealed class GamesController(
    JuegosMesaDbContext db,
    CoverStorageService storage,
    DatabaseInitializer initializer) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<BoardGameDto>>> List(
        [FromQuery] string? q,
        [FromQuery] int? players,
        [FromQuery] string? mood,
        [FromQuery] string? publisher,
        [FromQuery] int? maxDuration,
        [FromQuery] int? maxAge,
        [FromQuery] bool? hasExpansions,
        [FromQuery] bool? favorite,
        [FromQuery] string? sort,
        CancellationToken ct = default)
    {
        var games = await db.BoardGames.AsNoTracking().ToListAsync(ct);

        IEnumerable<BoardGame> filtered = games;

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = NormalizeSearch(q);
            filtered = filtered.Where(g =>
                NormalizeSearch(g.Name).Contains(term, StringComparison.Ordinal)
                || NormalizeSearch(g.Publisher).Contains(term, StringComparison.Ordinal)
                || NormalizeSearch(g.Description).Contains(term, StringComparison.Ordinal)
                || g.Moods.Any(m => NormalizeSearch(m).Contains(term, StringComparison.Ordinal))
                || g.Expansions.Any(e =>
                    NormalizeSearch(e.Name).Contains(term, StringComparison.Ordinal)
                    || (!string.IsNullOrWhiteSpace(e.Summary) && NormalizeSearch(e.Summary).Contains(term, StringComparison.Ordinal))));
        }

        if (players.HasValue && players.Value > 0)
        {
            var p = players.Value;
            filtered = filtered.Where(g => g.MinPlayers <= p && (g.UnlimitedPlayers || GetEffectiveMaxPlayers(g) >= p));
        }

        if (!string.IsNullOrWhiteSpace(mood))
        {
            var moodsWanted = mood.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (moodsWanted.Length > 0)
            {
                filtered = filtered.Where(g =>
                    moodsWanted.Any(wanted => g.Moods.Any(m => string.Equals(m, wanted, StringComparison.OrdinalIgnoreCase))));
            }
        }

        if (!string.IsNullOrWhiteSpace(publisher))
        {
            filtered = filtered.Where(g => string.Equals(g.Publisher, publisher.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        if (maxDuration.HasValue && maxDuration.Value > 0)
        {
            filtered = filtered.Where(g => g.DurationMinutes.HasValue && g.DurationMinutes.Value <= maxDuration.Value);
        }

        if (maxAge.HasValue && maxAge.Value > 0)
        {
            filtered = filtered.Where(g => g.MinAge <= maxAge.Value);
        }

        if (hasExpansions == true)
        {
            filtered = filtered.Where(g => g.Expansions.Count > 0);
        }

        if (favorite == true)
        {
            filtered = filtered.Where(g => g.IsFavorite);
        }

        filtered = (sort ?? "name-asc").ToLowerInvariant() switch
        {
            "name-desc" => filtered.OrderByDescending(g => g.Name, StringComparer.Create(CultureInfo.GetCultureInfo("es-AR"), true)),
            "duration-asc" => filtered.OrderBy(g => g.DurationMinutes ?? int.MaxValue).ThenBy(g => g.Name),
            "duration-desc" => filtered.OrderByDescending(g => g.DurationMinutes ?? -1).ThenBy(g => g.Name),
            "players-desc" => filtered.OrderByDescending(g => g.UnlimitedPlayers ? 999 : GetEffectiveMaxPlayers(g)).ThenBy(g => g.Name),
            "age-asc" => filtered.OrderBy(g => g.MinAge).ThenBy(g => g.Name),
            "newest" => filtered.OrderByDescending(g => g.CreatedAtUtc),
            "plays-desc" => filtered.OrderByDescending(g => g.PlayCount).ThenBy(g => g.Name),
            _ => filtered.OrderBy(g => g.Name, StringComparer.Create(CultureInfo.GetCultureInfo("es-AR"), true))
        };

        return Ok(filtered.Select(BoardGameDto.FromEntity).ToList());
    }

    [HttpGet("meta")]
    public async Task<ActionResult<CatalogMetaDto>> Meta(CancellationToken ct = default)
    {
        var games = await db.BoardGames.AsNoTracking().ToListAsync(ct);

        var moods = games
            .SelectMany(g => g.Moods)
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .GroupBy(m => m.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(grp => new FacetCountDto(grp.First(), grp.Count()))
            .OrderByDescending(x => x.Count)
            .ThenBy(x => x.Name)
            .ToList();

        var publishers = games
            .Where(g => !string.IsNullOrWhiteSpace(g.Publisher))
            .GroupBy(g => g.Publisher.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(grp => new FacetCountDto(grp.Key, grp.Count()))
            .OrderByDescending(x => x.Count)
            .ThenBy(x => x.Name)
            .ToList();

        return Ok(new CatalogMetaDto(
            TotalGames: games.Count,
            TotalExpansions: games.Sum(g => g.Expansions.Count),
            FavoriteCount: games.Count(g => g.IsFavorite),
            TotalPlays: games.Sum(g => g.PlayCount),
            Moods: moods,
            Publishers: publishers));
    }

    [HttpGet("{idOrSlug}")]
    public async Task<ActionResult<BoardGameDto>> GetOne(string idOrSlug, CancellationToken ct = default)
    {
        BoardGame? game;
        if (Guid.TryParse(idOrSlug, out var id))
        {
            game = await db.BoardGames.AsNoTracking().FirstOrDefaultAsync(g => g.Id == id, ct);
        }
        else
        {
            var slug = idOrSlug.Trim().ToLowerInvariant();
            game = await db.BoardGames.AsNoTracking().FirstOrDefaultAsync(g => g.Slug == slug, ct);
        }

        return game is null ? NotFound() : Ok(BoardGameDto.FromEntity(game));
    }

    [Authorize]
    [HttpGet("export")]
    public async Task<ActionResult<List<BoardGameDto>>> Export(CancellationToken ct = default)
    {
        var games = await db.BoardGames
            .AsNoTracking()
            .OrderBy(g => g.Name)
            .ToListAsync(ct);

        return Ok(games.Select(BoardGameDto.FromEntity).ToList());
    }

    [Authorize]
    [HttpPost("sync-catalog")]
    public async Task<IActionResult> SyncCatalog(CancellationToken ct = default)
    {
        var updated = await initializer.ApplySeedUpgradesAsync(force: true, ct);
        return Ok(new { updated });
    }

    [Authorize]
    [HttpPost]
    public async Task<ActionResult<BoardGameDto>> Create([FromBody] UpsertBoardGameRequest request, CancellationToken ct = default)
    {
        if (!request.UnlimitedPlayers && request.MaxPlayers < request.MinPlayers)
            return BadRequest(new { message = "El máximo de jugadores no puede ser menor al mínimo." });

        var now = DateTime.UtcNow;
        var slug = await GenerateUniqueSlugAsync(request.Name, null, ct);

        var entity = new BoardGame
        {
            Id = Guid.NewGuid(),
            Slug = slug,
            Name = request.Name.Trim(),
            MinPlayers = request.MinPlayers,
            MaxPlayers = request.UnlimitedPlayers ? Math.Max(request.MaxPlayers, 100) : request.MaxPlayers,
            UnlimitedPlayers = request.UnlimitedPlayers,
            Publisher = request.Publisher.Trim(),
            Moods = CleanList(request.Moods),
            MinAge = request.MinAge,
            DurationMinutes = request.DurationMinutes,
            DurationEstimated = false,
            Expansions = CleanExpansions(request.Expansions),
            Description = request.Description?.Trim() ?? string.Empty,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            ImageUrl = CleanImageUrl(request.ImageUrl),
            BggId = request.BggId is > 0 ? request.BggId : null,
            IsFavorite = request.IsFavorite ?? false,
            PlayCount = Math.Max(0, request.PlayCount ?? 0),
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        db.BoardGames.Add(entity);
        await db.SaveChangesAsync(ct);

        var dto = BoardGameDto.FromEntity(entity);
        return CreatedAtAction(nameof(GetOne), new { idOrSlug = entity.Id }, dto);
    }

    [Authorize]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<BoardGameDto>> Update(Guid id, [FromBody] UpsertBoardGameRequest request, CancellationToken ct = default)
    {
        if (!request.UnlimitedPlayers && request.MaxPlayers < request.MinPlayers)
            return BadRequest(new { message = "El máximo de jugadores no puede ser menor al mínimo." });

        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity is null)
            return NotFound();

        var previousImages = CollectLocalImages(entity);
        var newImage = CleanImageUrl(request.ImageUrl);
        var newExpansions = CleanExpansions(request.Expansions);

        if (!string.Equals(entity.Name, request.Name.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            entity.Slug = await GenerateUniqueSlugAsync(request.Name, entity.Id, ct);
        }

        entity.Name = request.Name.Trim();
        entity.MinPlayers = request.MinPlayers;
        entity.MaxPlayers = request.UnlimitedPlayers ? Math.Max(request.MaxPlayers, 100) : request.MaxPlayers;
        entity.UnlimitedPlayers = request.UnlimitedPlayers;
        entity.Publisher = request.Publisher.Trim();
        entity.Moods = CleanList(request.Moods);
        entity.MinAge = request.MinAge;
        entity.DurationMinutes = request.DurationMinutes;
        entity.DurationEstimated = false;
        entity.Expansions = newExpansions;
        entity.Description = request.Description?.Trim() ?? string.Empty;
        entity.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        entity.ImageUrl = newImage;
        entity.BggId = request.BggId is > 0 ? request.BggId : null;
        if (request.IsFavorite.HasValue)
            entity.IsFavorite = request.IsFavorite.Value;
        if (request.PlayCount.HasValue)
            entity.PlayCount = Math.Max(0, request.PlayCount.Value);
        entity.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        var currentImages = CollectLocalImages(entity);
        var removed = previousImages.Except(currentImages, StringComparer.OrdinalIgnoreCase).ToList();
        if (removed.Count > 0)
            await CleanupOrphanedImagesAsync(removed, ct);

        return Ok(BoardGameDto.FromEntity(entity));
    }

    [Authorize]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct = default)
    {
        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity is null)
            return NotFound();

        var oldImages = CollectLocalImages(entity);
        db.BoardGames.Remove(entity);
        await db.SaveChangesAsync(ct);

        if (oldImages.Count > 0)
            await CleanupOrphanedImagesAsync(oldImages, ct);

        return NoContent();
    }

    [Authorize]
    [HttpPost("{id:guid}/favorite")]
    public async Task<ActionResult<BoardGameDto>> ToggleFavorite(Guid id, CancellationToken ct = default)
    {
        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity is null)
            return NotFound();

        entity.IsFavorite = !entity.IsFavorite;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(BoardGameDto.FromEntity(entity));
    }

    [Authorize]
    [HttpPost("{id:guid}/play")]
    public async Task<ActionResult<BoardGameDto>> RecordPlay(Guid id, [FromBody] PlayDeltaRequest? request, CancellationToken ct = default)
    {
        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id, ct);
        if (entity is null)
            return NotFound();

        var delta = request?.Delta ?? 1;
        entity.PlayCount = Math.Max(0, entity.PlayCount + delta);
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(BoardGameDto.FromEntity(entity));
    }

    private async Task CleanupOrphanedImagesAsync(List<string> candidates, CancellationToken ct)
    {
        var allGames = await db.BoardGames.AsNoTracking().ToListAsync(ct);
        var inUse = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var g in allGames)
        {
            foreach (var img in CollectLocalImages(g))
                inUse.Add(img);
        }

        foreach (var img in candidates)
        {
            if (!inUse.Contains(img))
                storage.TryDeleteLocalCover(img);
        }
    }

    private static List<string> CollectLocalImages(BoardGame g)
    {
        var list = new List<string>();
        if (!string.IsNullOrWhiteSpace(g.ImageUrl) && g.ImageUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            list.Add(g.ImageUrl);
        foreach (var exp in g.Expansions)
        {
            if (!string.IsNullOrWhiteSpace(exp.ImageUrl) && exp.ImageUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
                list.Add(exp.ImageUrl);
        }
        return list;
    }

    private static int GetEffectiveMaxPlayers(BoardGame g)
    {
        var max = g.MaxPlayers;
        foreach (var exp in g.Expansions)
        {
            if (exp.AddsPlayers && exp.NewMaxPlayers.HasValue && exp.NewMaxPlayers.Value > max)
                max = exp.NewMaxPlayers.Value;
        }
        return max;
    }

    private async Task<string> GenerateUniqueSlugAsync(string name, Guid? excludeId, CancellationToken ct)
    {
        var baseSlug = SlugService.Slugify(name);
        var candidate = baseSlug;
        var suffix = 2;

        while (await db.BoardGames.AnyAsync(g => g.Slug == candidate && (!excludeId.HasValue || g.Id != excludeId.Value), ct))
        {
            candidate = $"{baseSlug}-{suffix++}";
        }

        return candidate;
    }

    private static List<string> CleanList(List<string>? values)
    {
        if (values is null)
            return [];

        return values
            .Where(v => !string.IsNullOrWhiteSpace(v))
            .Select(v => v.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static List<GameExpansion> CleanExpansions(List<GameExpansionDto>? items)
    {
        if (items is null)
            return [];

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<GameExpansion>();
        foreach (var dto in items)
        {
            var name = dto.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name) || !seen.Add(name))
                continue;

            result.Add(new GameExpansion
            {
                Name = name.Length > 140 ? name[..140] : name,
                Summary = string.IsNullOrWhiteSpace(dto.Summary) ? null : dto.Summary.Trim()[..Math.Min(dto.Summary.Trim().Length, 400)],
                ImageUrl = CleanImageUrl(dto.ImageUrl),
                AddsPlayers = dto.AddsPlayers,
                NewMaxPlayers = dto.AddsPlayers && dto.NewMaxPlayers is > 0 ? dto.NewMaxPlayers : null,
                Difficulty = string.IsNullOrWhiteSpace(dto.Difficulty) ? null : dto.Difficulty.Trim()[..Math.Min(dto.Difficulty.Trim().Length, 60)],
                MinAge = dto.MinAge is > 0 ? dto.MinAge : null,
                DurationMinutes = dto.DurationMinutes is > 0 ? dto.DurationMinutes : null
            });
        }
        return result;
    }

    private static string? CleanImageUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var trimmed = raw.Trim();
        if (trimmed.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            return trimmed;

        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            return trimmed;

        return null;
    }

    private static string NormalizeSearch(string value)
    {
        var normalized = value.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(ch));
        }
        return sb.ToString();
    }
}
