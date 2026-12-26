namespace JuegosMesa.Api.Domain;

public static class UserRoles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string User = "User";
}

public static class ThemePalettes
{
    public const string Default = "arcade";

    public static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        "arcade",
        "sunset",
        "emerald",
        "ocean",
        "berry",
        "lime",
        "ruby",
        "amber"
    };

    public static string Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return Default;

        var trimmed = raw.Trim().ToLowerInvariant();
        return Allowed.Contains(trimmed) ? trimmed : Default;
    }
}

public sealed class AppUser
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public string CustomSlug { get; set; } = string.Empty;
    public string? CollectionTitle { get; set; }
    public string? CollectionSubtitle { get; set; }
    public string ThemePalette { get; set; } = ThemePalettes.Default;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = UserRoles.User;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}
