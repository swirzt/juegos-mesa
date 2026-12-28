namespace JuegosMesa.Api.Domain;

public sealed class GameExpansion
{
    public string Name { get; set; } = string.Empty;
    public string? Summary { get; set; }
    public string? ImageUrl { get; set; }
    public bool AddsPlayers { get; set; }
    public int? NewMaxPlayers { get; set; }
    public string? Difficulty { get; set; }
    public int? MinAge { get; set; }
    public int? DurationMinutes { get; set; }
    public int? MaxDurationMinutes { get; set; }
}
