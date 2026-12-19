using System.ComponentModel.DataAnnotations;
using JuegosMesa.Api.Domain;

namespace JuegosMesa.Api.Contracts;

public sealed record BoardGameDto(
    Guid Id,
    string Slug,
    string Name,
    int MinPlayers,
    int MaxPlayers,
    bool UnlimitedPlayers,
    string Publisher,
    List<string> Moods,
    int MinAge,
    int? DurationMinutes,
    bool DurationEstimated,
    List<string> Expansions,
    string Description,
    string? Notes,
    string? ImageUrl,
    bool IsFavorite,
    int PlayCount,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc)
{
    public static BoardGameDto FromEntity(BoardGame g) => new(
        g.Id,
        g.Slug,
        g.Name,
        g.MinPlayers,
        g.MaxPlayers,
        g.UnlimitedPlayers,
        g.Publisher,
        g.Moods,
        g.MinAge,
        g.DurationMinutes,
        g.DurationEstimated,
        g.Expansions,
        g.Description,
        g.Notes,
        g.ImageUrl,
        g.IsFavorite,
        g.PlayCount,
        g.CreatedAtUtc,
        g.UpdatedAtUtc);
}

public sealed record UpsertBoardGameRequest(
    [Required, StringLength(160, MinimumLength = 1)] string Name,
    [Range(1, 99)] int MinPlayers,
    [Range(1, 500)] int MaxPlayers,
    bool UnlimitedPlayers,
    [Required, StringLength(120, MinimumLength = 1)] string Publisher,
    List<string>? Moods,
    [Range(1, 99)] int MinAge,
    [Range(1, 1440)] int? DurationMinutes,
    List<string>? Expansions,
    [StringLength(600)] string? Description,
    [StringLength(1000)] string? Notes,
    [StringLength(500)] string? ImageUrl,
    bool? IsFavorite,
    int? PlayCount);

public sealed record PlayDeltaRequest(int Delta = 1);

public sealed record FacetCountDto(string Name, int Count);

public sealed record CatalogMetaDto(
    int TotalGames,
    int TotalExpansions,
    int FavoriteCount,
    int TotalPlays,
    List<FacetCountDto> Moods,
    List<FacetCountDto> Publishers);
