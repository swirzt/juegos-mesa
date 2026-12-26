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
[Route("api/catalog")]
public sealed class CatalogController(JuegosMesaDbContext db) : ControllerBase
{
    [HttpGet("directory")]
    public async Task<ActionResult<List<DirectoryUserDto>>> Directory(CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.Role == UserRoles.SuperAdmin ? 0 : 1)
            .ThenBy(u => u.DisplayName)
            .ToListAsync(ct);

        var visibleGames = await db.BoardGames.AsNoTracking()
            .Where(g => g.Visibility != GameVisibility.Private)
            .Select(g => new { g.OwnerId, g.Visibility })
            .ToListAsync(ct);

        var statsByOwner = visibleGames
            .GroupBy(g => g.OwnerId)
            .ToDictionary(
                grp => grp.Key,
                grp => (Visible: grp.Count(), Public: grp.Count(x => x.Visibility == GameVisibility.Public)));

        var result = users.Select(u =>
        {
            var stats = statsByOwner.GetValueOrDefault(u.Id, (Visible: 0, Public: 0));
            var profile = UserPublicProfileDto.FromEntity(u);
            return new DirectoryUserDto(
                u.CustomSlug,
                u.DisplayName,
                profile.CollectionTitle,
                u.CollectionSubtitle,
                profile.ThemePalette,
                stats.Visible,
                stats.Public);
        }).ToList();

        return Ok(result);
    }

    [Authorize]
    [HttpGet("community")]
    public async Task<ActionResult<List<CommunityGameDto>>> Community(
        [FromQuery] string? q,
        [FromQuery] bool includeMine = false,
        CancellationToken ct = default)
    {
        var currentUserId = User.GetUserId();
        var query = db.BoardGames.AsNoTracking()
            .Where(g => g.Visibility == GameVisibility.Public);

        if (!includeMine && currentUserId.HasValue)
        {
            query = query.Where(g => g.OwnerId != currentUserId.Value);
        }

        var games = await query.ToListAsync(ct);

        var ownerIds = games.Select(g => g.OwnerId).Distinct().ToList();
        var ownersById = ownerIds.Count > 0
            ? await db.Users.AsNoTracking()
                .Where(u => ownerIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, ct)
            : new Dictionary<Guid, AppUser>();

        IEnumerable<BoardGame> filtered = games;
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = NormalizeSearch(q);
            filtered = filtered.Where(g =>
                NormalizeSearch(g.Name).Contains(term, StringComparison.Ordinal)
                || NormalizeSearch(g.Publisher).Contains(term, StringComparison.Ordinal)
                || NormalizeSearch(g.Description).Contains(term, StringComparison.Ordinal)
                || g.Moods.Any(m => NormalizeSearch(m).Contains(term, StringComparison.Ordinal))
                || (ownersById.TryGetValue(g.OwnerId, out var owner)
                    && (NormalizeSearch(owner.DisplayName).Contains(term, StringComparison.Ordinal)
                        || NormalizeSearch(owner.CustomSlug).Contains(term, StringComparison.Ordinal))));
        }

        var esComparer = StringComparer.Create(CultureInfo.GetCultureInfo("es-AR"), true);
        var items = filtered
            .OrderBy(g => g.Name, esComparer)
            .Select(g =>
            {
                ownersById.TryGetValue(g.OwnerId, out var owner);
                return new CommunityGameDto(
                    BoardGameDto.FromEntity(g, includePrivateFields: false),
                    owner?.DisplayName ?? "Usuario",
                    owner?.CustomSlug ?? string.Empty);
            })
            .ToList();

        return Ok(items);
    }

    [HttpGet("{userSlug}")]
    public async Task<ActionResult<UserCatalogResponse>> GetUserCatalog(string userSlug, CancellationToken ct)
    {
        var normalized = SlugService.NormalizeUserSlug(userSlug);
        var owner = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.CustomSlug == normalized, ct);

        if (owner is null)
            return NotFound(new { message = $"No encontramos ninguna ludoteca en '/{userSlug}'." });

        var currentUserId = User.GetUserId();
        var isOwner = currentUserId.HasValue && currentUserId.Value == owner.Id;

        var query = db.BoardGames.AsNoTracking().Where(g => g.OwnerId == owner.Id);
        if (!isOwner)
        {
            query = query.Where(g => g.Visibility != GameVisibility.Private);
        }

        var games = await query.ToListAsync(ct);
        var esComparer = StringComparer.Create(CultureInfo.GetCultureInfo("es-AR"), true);
        var ordered = games
            .OrderBy(g => g.Name, esComparer)
            .Select(g => BoardGameDto.FromEntity(g, includePrivateFields: isOwner))
            .ToList();

        return Ok(new UserCatalogResponse(
            UserPublicProfileDto.FromEntity(owner),
            isOwner,
            ordered));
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
