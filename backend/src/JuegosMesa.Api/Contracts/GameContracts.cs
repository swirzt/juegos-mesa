using System.ComponentModel.DataAnnotations;
using JuegosMesa.Api.Domain;

namespace JuegosMesa.Api.Contracts;

public sealed record GameExpansionDto(
    string Name,
    string? Summary,
    string? ImageUrl,
    bool AddsPlayers,
    int? NewMaxPlayers,
    string? Difficulty,
    int? MinAge,
    int? DurationMinutes)
{
    public static GameExpansionDto FromEntity(GameExpansion e) => new(
        e.Name,
        e.Summary,
        e.ImageUrl,
        e.AddsPlayers,
        e.NewMaxPlayers,
        e.Difficulty,
        e.MinAge,
        e.DurationMinutes);
}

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
    List<GameExpansionDto> Expansions,
    string Description,
    string? Notes,
    string? ImageUrl,
    int? BggId,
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
        g.Expansions.Select(GameExpansionDto.FromEntity).ToList(),
        g.Description,
        g.Notes,
        g.ImageUrl,
        g.BggId,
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
    List<GameExpansionDto>? Expansions,
    [StringLength(600)] string? Description,
    [StringLength(1000)] string? Notes,
    [StringLength(500)] string? ImageUrl,
    int? BggId,
    bool? IsFavorite,
    int? PlayCount);

public sealed record PlayDeltaRequest(int Delta = 1);

public sealed record CoverFromUrlRequest(
    [Required, StringLength(1000)] string Url,
    [StringLength(160)] string? NameHint);

public sealed record FacetCountDto(string Name, int Count);

public sealed record CatalogMetaDto(
    int TotalGames,
    int TotalExpansions,
    int FavoriteCount,
    int TotalPlays,
    List<FacetCountDto> Moods,
    List<FacetCountDto> Publishers);

public sealed record BggSearchHitDto(
    int BggId,
    string Name,
    int? YearPublished,
    string? ThumbnailUrl,
    string? ShortDescription,
    string BggUrl);

public sealed record BggVersionDto(
    int VersionId,
    string Name,
    int? YearPublished,
    List<string> Publishers,
    List<string> Languages,
    string? ImageUrl,
    string? ThumbnailUrl);

public sealed record BggGameDetailDto(
    int BggId,
    string Name,
    int? YearPublished,
    int? MinPlayers,
    int? MaxPlayers,
    int? MinAge,
    int? DurationMinutes,
    string? ShortDescription,
    string? ImageUrl,
    string BggUrl,
    List<string> SuggestedMoods,
    List<string> Publishers,
    List<string> Categories,
    List<BggVersionDto> Versions);
