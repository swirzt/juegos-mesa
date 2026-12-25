namespace JuegosMesa.Api.Domain;

public static class UserRoles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string User = "User";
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
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = UserRoles.User;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}
