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
[Route("api/v1/games")]
public sealed class GamesController(
    JuegosMesaDbContext db,
    CoverStorageService storage,
    DatabaseInitializer initializer,
    IHttpClientFactory httpClientFactory) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<BoardGameDto>>> List(
        [FromQuery] string? q,
        [FromQuery] int? players,
        [FromQuery] string? mood,
        [FromQuery] string? publisher,
        [FromQuery] int? minDuration,
        [FromQuery] int? maxDuration,
        [FromQuery] int? maxAge,
        [FromQuery] bool? hasExpansions,
        [FromQuery] bool? favorite,
        [FromQuery] string? visibility,
        [FromQuery] string? sort,
        CancellationToken ct = default)
    {
        var (ownerId, isOwner) = await ResolveTargetOwnerAsync(ct);
        if (!ownerId.HasValue)
            return Ok(new List<BoardGameDto>());

        var query = db.BoardGames.AsNoTracking().Where(g => g.OwnerId == ownerId.Value);
        if (!isOwner)
        {
            query = query.Where(g => g.Visibility != GameVisibility.Private);
        }
        else if (!string.IsNullOrWhiteSpace(visibility)
            && GameVisibilityExtensions.TryParseApiString(visibility, out var parsedVisibility))
        {
            query = query.Where(g => g.Visibility == parsedVisibility);
        }

        var games = await query.ToListAsync(ct);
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

        if ((minDuration.HasValue && minDuration.Value > 0) || (maxDuration.HasValue && maxDuration.Value > 0))
        {
            var filterMin = minDuration is > 0 ? minDuration.Value : (int?)null;
            var filterMax = maxDuration is > 0 ? maxDuration.Value : (int?)null;
            filtered = filtered.Where(g =>
            {
                if (!g.DurationMinutes.HasValue)
                    return false;
                var gameMin = g.DurationMinutes.Value;
                var gameMax = GetEffectiveMaxDuration(g) ?? gameMin;
                if (filterMin.HasValue && gameMax < filterMin.Value)
                    return false;
                if (filterMax.HasValue && gameMin > filterMax.Value)
                    return false;
                return true;
            });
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
            "duration-asc" => filtered
                .OrderBy(g => g.DurationMinutes ?? int.MaxValue)
                .ThenBy(g => GetEffectiveMaxDuration(g) ?? int.MaxValue)
                .ThenBy(g => g.Name),
            "duration-desc" => filtered
                .OrderByDescending(g => GetEffectiveMaxDuration(g) ?? -1)
                .ThenByDescending(g => g.DurationMinutes ?? -1)
                .ThenBy(g => g.Name),
            "players-desc" => filtered.OrderByDescending(g => g.UnlimitedPlayers ? 999 : GetEffectiveMaxPlayers(g)).ThenBy(g => g.Name),
            "age-asc" => filtered.OrderBy(g => g.MinAge).ThenBy(g => g.Name),
            "newest" => filtered.OrderByDescending(g => g.CreatedAtUtc),
            "plays-desc" => filtered.OrderByDescending(g => g.PlayCount).ThenBy(g => g.Name),
            _ => filtered.OrderBy(g => g.Name, StringComparer.Create(CultureInfo.GetCultureInfo("es-AR"), true))
        };

        return Ok(filtered.Select(g => BoardGameDto.FromEntity(g, includePrivateFields: isOwner)).ToList());
    }

    [HttpGet("meta")]
    public async Task<ActionResult<CatalogMetaDto>> Meta(CancellationToken ct = default)
    {
        var (ownerId, isOwner) = await ResolveTargetOwnerAsync(ct);
        if (!ownerId.HasValue)
            return Ok(new CatalogMetaDto(0, 0, 0, 0, [], []));

        var query = db.BoardGames.AsNoTracking().Where(g => g.OwnerId == ownerId.Value);
        if (!isOwner)
            query = query.Where(g => g.Visibility != GameVisibility.Private);

        var games = await query.ToListAsync(ct);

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
        var currentUserId = User.GetUserId();
        BoardGame? game;

        if (Guid.TryParse(idOrSlug, out var id))
        {
            game = await db.BoardGames.AsNoTracking().FirstOrDefaultAsync(g => g.Id == id, ct);
        }
        else
        {
            var (ownerId, _) = await ResolveTargetOwnerAsync(ct);
            if (!ownerId.HasValue)
                return NotFound();

            var slug = idOrSlug.Trim().ToLowerInvariant();
            game = await db.BoardGames.AsNoTracking()
                .FirstOrDefaultAsync(g => g.OwnerId == ownerId.Value && g.Slug == slug, ct);
        }

        if (game is null)
            return NotFound();

        var isOwner = currentUserId.HasValue && currentUserId.Value == game.OwnerId;
        if (game.Visibility == GameVisibility.Private && !isOwner)
            return NotFound();

        return Ok(BoardGameDto.FromEntity(game, includePrivateFields: isOwner));
    }

    [Authorize]
    [HttpGet("export")]
    public async Task<ActionResult<List<BoardGameDto>>> Export(CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var games = await db.BoardGames
            .AsNoTracking()
            .Where(g => g.OwnerId == ownerId.Value)
            .OrderBy(g => g.Name)
            .ToListAsync(ct);

        return Ok(games.Select(g => BoardGameDto.FromEntity(g, includePrivateFields: true)).ToList());
    }

    [Authorize(Policy = "WebSessionOnly", Roles = UserRoles.SuperAdmin)]
    [HttpPost("sync-catalog")]
    public async Task<IActionResult> SyncCatalog(CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var updated = await initializer.ApplySeedUpgradesAsync(ownerId.Value, force: true, ct);
        return Ok(new { updated });
    }

    [Authorize]
    [HttpPost]
    public async Task<ActionResult<BoardGameDto>> Create([FromBody] UpsertBoardGameRequest request, CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        if (!request.UnlimitedPlayers && request.MaxPlayers < request.MinPlayers)
            return BadRequest(new { message = "El máximo de jugadores no puede ser menor al mínimo." });

        var (durationOk, durationError, durationMin, durationMax) =
            NormalizeDuration(request.DurationMinutes, request.MaxDurationMinutes);
        if (!durationOk)
            return BadRequest(new { message = durationError });

        var visibility = ParseVisibilityOrDefault(request.Visibility, GameVisibility.Normal);
        var now = DateTime.UtcNow;
        var slug = await GenerateUniqueSlugAsync(ownerId.Value, request.Name, null, ct);

        var entity = new BoardGame
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId.Value,
            Slug = slug,
            Name = request.Name.Trim(),
            MinPlayers = request.MinPlayers,
            MaxPlayers = request.UnlimitedPlayers ? Math.Max(request.MaxPlayers, 100) : request.MaxPlayers,
            UnlimitedPlayers = request.UnlimitedPlayers,
            Publisher = request.Publisher.Trim(),
            Moods = CleanList(request.Moods),
            MinAge = request.MinAge,
            DurationMinutes = durationMin,
            MaxDurationMinutes = durationMax,
            DurationEstimated = false,
            Expansions = CleanExpansions(request.Expansions),
            Description = request.Description?.Trim() ?? string.Empty,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            ImageUrl = CleanImageUrl(request.ImageUrl),
            BggId = request.BggId is > 0 ? request.BggId : null,
            IsFavorite = request.IsFavorite ?? false,
            PlayCount = Math.Max(0, request.PlayCount ?? 0),
            Visibility = visibility,
            CopiedFromGameId = request.CopiedFromGameId,
            CopiedFromOwner = string.IsNullOrWhiteSpace(request.CopiedFromOwner) ? null : request.CopiedFromOwner.Trim()[..Math.Min(request.CopiedFromOwner.Trim().Length, 80)],
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        db.BoardGames.Add(entity);
        await db.SaveChangesAsync(ct);

        var dto = BoardGameDto.FromEntity(entity, includePrivateFields: true);
        return CreatedAtAction(nameof(GetOne), new { idOrSlug = entity.Id }, dto);
    }

    [Authorize]
    [HttpPost("bulk")]
    public async Task<ActionResult<BulkCreateGamesResponse>> BulkCreate(
        [FromBody] BulkCreateGamesRequest request,
        CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        if (request.Games is null || request.Games.Count == 0)
            return BadRequest(new { message = "Enviá al menos un juego en el array 'games'." });

        if (request.Games.Count > 250)
            return BadRequest(new { message = "Podés cargar hasta 250 juegos por request." });

        var existingGames = await db.BoardGames.AsNoTracking()
            .Where(g => g.OwnerId == ownerId.Value)
            .Select(g => new { g.Name, g.Slug })
            .ToListAsync(ct);

        var existingNames = new HashSet<string>(
            existingGames.Select(g => NormalizeSearch(g.Name)),
            StringComparer.Ordinal);
        var usedSlugs = new HashSet<string>(existingGames.Select(g => g.Slug), StringComparer.OrdinalIgnoreCase);

        var createdEntities = new List<BoardGame>();
        var skippedNames = new List<string>();
        var errors = new List<BulkGameErrorDto>();
        var http = request.DownloadExternalCovers ? httpClientFactory.CreateClient("CoverDownloader") : null;
        var now = DateTime.UtcNow;

        for (var i = 0; i < request.Games.Count; i++)
        {
            var item = request.Games[i];
            var name = item.Name?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(name))
            {
                errors.Add(new BulkGameErrorDto(i, string.Empty, "El nombre es obligatorio."));
                continue;
            }

            var normName = NormalizeSearch(name);
            if (request.SkipDuplicates && existingNames.Contains(normName))
            {
                skippedNames.Add(name);
                continue;
            }

            var minPlayers = Math.Clamp(item.MinPlayers ?? 2, 1, 99);
            var unlimited = item.UnlimitedPlayers ?? false;
            var maxPlayers = unlimited
                ? Math.Max(item.MaxPlayers ?? 100, 100)
                : Math.Clamp(item.MaxPlayers ?? Math.Max(minPlayers, 4), minPlayers, 500);
            var minAge = Math.Clamp(item.MinAge ?? 8, 1, 99);
            var publisher = string.IsNullOrWhiteSpace(item.Publisher) ? "Sin especificar" : item.Publisher.Trim();
            if (publisher.Length > 120) publisher = publisher[..120];
            if (name.Length > 160) name = name[..160];

            var imageUrl = CleanImageUrl(item.ImageUrl);
            if (request.DownloadExternalCovers && http is not null
                && !string.IsNullOrWhiteSpace(imageUrl)
                && imageUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase))
            {
                var (ok, savedUrl, _) = await storage.SaveCoverFromUrlAsync(http, imageUrl, name, ct);
                if (ok && !string.IsNullOrWhiteSpace(savedUrl))
                    imageUrl = savedUrl;
            }

            var baseSlug = SlugService.Slugify(name);
            var candidate = baseSlug;
            var suffix = 2;
            while (!usedSlugs.Add(candidate))
            {
                candidate = $"{baseSlug}-{suffix++}";
            }

            var description = item.Description?.Trim() ?? string.Empty;
            if (description.Length > 600) description = description[..600];

            var notes = string.IsNullOrWhiteSpace(item.Notes) ? null : item.Notes.Trim();
            if (notes is { Length: > 1000 }) notes = notes[..1000];

            var bulkDurationMin = item.DurationMinutes is > 0 and <= 1440 ? item.DurationMinutes : null;
            var bulkDurationMax = item.MaxDurationMinutes is > 0 and <= 1440 ? item.MaxDurationMinutes : null;
            if (!bulkDurationMin.HasValue && bulkDurationMax.HasValue)
            {
                bulkDurationMin = bulkDurationMax;
                bulkDurationMax = null;
            }
            else if (bulkDurationMin.HasValue && bulkDurationMax.HasValue && bulkDurationMax.Value <= bulkDurationMin.Value)
            {
                bulkDurationMax = null;
            }

            var entity = new BoardGame
            {
                Id = Guid.NewGuid(),
                OwnerId = ownerId.Value,
                Slug = candidate,
                Name = name,
                MinPlayers = minPlayers,
                MaxPlayers = maxPlayers,
                UnlimitedPlayers = unlimited,
                Publisher = publisher,
                Moods = CleanList(item.Moods),
                MinAge = minAge,
                DurationMinutes = bulkDurationMin,
                MaxDurationMinutes = bulkDurationMax,
                DurationEstimated = false,
                Expansions = CleanExpansions(item.Expansions),
                Description = description,
                Notes = notes,
                ImageUrl = imageUrl,
                BggId = item.BggId is > 0 ? item.BggId : null,
                IsFavorite = item.IsFavorite ?? false,
                PlayCount = Math.Max(0, item.PlayCount ?? 0),
                Visibility = ParseVisibilityOrDefault(item.Visibility, GameVisibility.Normal),
                CreatedAtUtc = now.AddMilliseconds(i),
                UpdatedAtUtc = now.AddMilliseconds(i)
            };

            createdEntities.Add(entity);
            existingNames.Add(normName);
        }

        if (createdEntities.Count > 0)
        {
            db.BoardGames.AddRange(createdEntities);
            await db.SaveChangesAsync(ct);
        }

        return Ok(new BulkCreateGamesResponse(
            CreatedCount: createdEntities.Count,
            SkippedCount: skippedNames.Count,
            ErrorCount: errors.Count,
            Created: createdEntities.Select(g => BoardGameDto.FromEntity(g, includePrivateFields: true)).ToList(),
            SkippedNames: skippedNames,
            Errors: errors));
    }

    [Authorize]
    [HttpPost("import/{sourceGameId:guid}")]
    public async Task<ActionResult<BoardGameDto>> ImportPublicGame(Guid sourceGameId, CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var source = await db.BoardGames.AsNoTracking()
            .FirstOrDefaultAsync(g => g.Id == sourceGameId && g.Visibility == GameVisibility.Public, ct);

        if (source is null)
            return NotFound(new { message = "Juego público no encontrado o ya no está compartido." });

        var sourceOwner = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == source.OwnerId, ct);

        var now = DateTime.UtcNow;
        var slug = await GenerateUniqueSlugAsync(ownerId.Value, source.Name, null, ct);

        var copy = new BoardGame
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId.Value,
            Slug = slug,
            Name = source.Name,
            MinPlayers = source.MinPlayers,
            MaxPlayers = source.MaxPlayers,
            UnlimitedPlayers = source.UnlimitedPlayers,
            Publisher = source.Publisher,
            Moods = [.. source.Moods],
            MinAge = source.MinAge,
            DurationMinutes = source.DurationMinutes,
            MaxDurationMinutes = source.MaxDurationMinutes,
            DurationEstimated = source.DurationEstimated,
            Expansions = source.Expansions.Select(e => new GameExpansion
            {
                Name = e.Name,
                Summary = e.Summary,
                ImageUrl = e.ImageUrl,
                AddsPlayers = e.AddsPlayers,
                NewMaxPlayers = e.NewMaxPlayers,
                Difficulty = e.Difficulty,
                MinAge = e.MinAge,
                DurationMinutes = e.DurationMinutes,
                MaxDurationMinutes = e.MaxDurationMinutes
            }).ToList(),
            Description = source.Description,
            Notes = null,
            ImageUrl = source.ImageUrl,
            BggId = source.BggId,
            IsFavorite = false,
            PlayCount = 0,
            Visibility = GameVisibility.Normal,
            CopiedFromGameId = source.Id,
            CopiedFromOwner = sourceOwner?.DisplayName,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        db.BoardGames.Add(copy);
        await db.SaveChangesAsync(ct);

        var dto = BoardGameDto.FromEntity(copy, includePrivateFields: true);
        return CreatedAtAction(nameof(GetOne), new { idOrSlug = copy.Id }, dto);
    }

    [Authorize]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<BoardGameDto>> Update(Guid id, [FromBody] UpsertBoardGameRequest request, CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        if (!request.UnlimitedPlayers && request.MaxPlayers < request.MinPlayers)
            return BadRequest(new { message = "El máximo de jugadores no puede ser menor al mínimo." });

        var (durationOk, durationError, durationMin, durationMax) =
            NormalizeDuration(request.DurationMinutes, request.MaxDurationMinutes);
        if (!durationOk)
            return BadRequest(new { message = durationError });

        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id && g.OwnerId == ownerId.Value, ct);
        if (entity is null)
            return NotFound();

        var previousImages = CollectLocalImages(entity);
        var newImage = CleanImageUrl(request.ImageUrl);
        var newExpansions = CleanExpansions(request.Expansions);

        if (!string.Equals(entity.Name, request.Name.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            entity.Slug = await GenerateUniqueSlugAsync(ownerId.Value, request.Name, entity.Id, ct);
        }

        entity.Name = request.Name.Trim();
        entity.MinPlayers = request.MinPlayers;
        entity.MaxPlayers = request.UnlimitedPlayers ? Math.Max(request.MaxPlayers, 100) : request.MaxPlayers;
        entity.UnlimitedPlayers = request.UnlimitedPlayers;
        entity.Publisher = request.Publisher.Trim();
        entity.Moods = CleanList(request.Moods);
        entity.MinAge = request.MinAge;
        entity.DurationMinutes = durationMin;
        entity.MaxDurationMinutes = durationMax;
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
        if (!string.IsNullOrWhiteSpace(request.Visibility))
            entity.Visibility = ParseVisibilityOrDefault(request.Visibility, entity.Visibility);
        entity.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        var currentImages = CollectLocalImages(entity);
        var removed = previousImages.Except(currentImages, StringComparer.OrdinalIgnoreCase).ToList();
        if (removed.Count > 0)
            await CleanupOrphanedImagesAsync(removed, ct);

        return Ok(BoardGameDto.FromEntity(entity, includePrivateFields: true));
    }

    [Authorize]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id && g.OwnerId == ownerId.Value, ct);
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
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id && g.OwnerId == ownerId.Value, ct);
        if (entity is null)
            return NotFound();

        entity.IsFavorite = !entity.IsFavorite;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(BoardGameDto.FromEntity(entity, includePrivateFields: true));
    }

    [Authorize]
    [HttpPost("{id:guid}/play")]
    public async Task<ActionResult<BoardGameDto>> RecordPlay(Guid id, [FromBody] PlayDeltaRequest? request, CancellationToken ct = default)
    {
        var ownerId = User.GetUserId();
        if (!ownerId.HasValue)
            return Unauthorized();

        var entity = await db.BoardGames.FirstOrDefaultAsync(g => g.Id == id && g.OwnerId == ownerId.Value, ct);
        if (entity is null)
            return NotFound();

        var delta = request?.Delta ?? 1;
        entity.PlayCount = Math.Max(0, entity.PlayCount + delta);
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(BoardGameDto.FromEntity(entity, includePrivateFields: true));
    }

    private async Task<(Guid? OwnerId, bool IsOwner)> ResolveTargetOwnerAsync(CancellationToken ct)
    {
        var currentUserId = User.GetUserId();
        if (currentUserId.HasValue)
            return (currentUserId.Value, true);

        var primaryOwner = await db.Users.AsNoTracking()
            .OrderBy(u => u.Role == UserRoles.SuperAdmin ? 0 : 1)
            .ThenBy(u => u.CreatedAtUtc)
            .Select(u => (Guid?)u.Id)
            .FirstOrDefaultAsync(ct);

        return (primaryOwner, false);
    }

    private static GameVisibility ParseVisibilityOrDefault(string? raw, GameVisibility fallback) =>
        GameVisibilityExtensions.TryParseApiString(raw, out var parsed) ? parsed : fallback;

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

    private static int? GetEffectiveMaxDuration(BoardGame g)
    {
        if (!g.DurationMinutes.HasValue)
            return null;
        return g.MaxDurationMinutes.HasValue && g.MaxDurationMinutes.Value > g.DurationMinutes.Value
            ? g.MaxDurationMinutes.Value
            : g.DurationMinutes.Value;
    }

    private static (bool Valid, string? Error, int? Min, int? Max) NormalizeDuration(int? min, int? max)
    {
        if (!min.HasValue && max.HasValue)
            return (false, "Si cargás una duración máxima, indicá también la duración mínima.", null, null);

        if (min.HasValue && max.HasValue)
        {
            if (max.Value < min.Value)
                return (false, "La duración máxima no puede ser menor a la mínima.", null, null);
            if (max.Value == min.Value)
                return (true, null, min.Value, null);
            return (true, null, min.Value, max.Value);
        }

        return (true, null, min, null);
    }

    private async Task<string> GenerateUniqueSlugAsync(Guid ownerId, string name, Guid? excludeId, CancellationToken ct)
    {
        var baseSlug = SlugService.Slugify(name);
        var candidate = baseSlug;
        var suffix = 2;

        while (await db.BoardGames.AnyAsync(
            g => g.OwnerId == ownerId && g.Slug == candidate && (!excludeId.HasValue || g.Id != excludeId.Value),
            ct))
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
                DurationMinutes = dto.DurationMinutes is > 0 and <= 1440 ? dto.DurationMinutes : null,
                MaxDurationMinutes = dto.DurationMinutes is > 0 and <= 1440
                    && dto.MaxDurationMinutes is > 0 and <= 1440
                    && dto.MaxDurationMinutes > dto.DurationMinutes
                        ? dto.MaxDurationMinutes
                        : null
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
