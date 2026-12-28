namespace JuegosMesa.Api.Domain;

public sealed class BoardGame
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }
    public AppUser? Owner { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int MinPlayers { get; set; } = 1;
    public int MaxPlayers { get; set; } = 4;
    public bool UnlimitedPlayers { get; set; }
    public string Publisher { get; set; } = string.Empty;
    public List<string> Moods { get; set; } = [];
    public int MinAge { get; set; } = 6;
    public int? DurationMinutes { get; set; }
    public int? MaxDurationMinutes { get; set; }
    public bool DurationEstimated { get; set; }
    public List<GameExpansion> Expansions { get; set; } = [];
    public string Description { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string? ImageUrl { get; set; }
    public int? BggId { get; set; }
    public bool IsFavorite { get; set; }
    public int PlayCount { get; set; }
    public GameVisibility Visibility { get; set; } = GameVisibility.Normal;
    public Guid? CopiedFromGameId { get; set; }
    public string? CopiedFromOwner { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}
