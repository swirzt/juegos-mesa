using System.ComponentModel.DataAnnotations;
using JuegosMesa.Api.Domain;

namespace JuegosMesa.Api.Contracts;

public sealed record UserProfileDto(
    Guid Id,
    string Username,
    string? Email,
    string DisplayName,
    string CustomSlug,
    string? CollectionTitle,
    string? CollectionSubtitle,
    string ThemePalette,
    string Role)
{
    public static UserProfileDto FromEntity(AppUser u) => new(
        u.Id,
        u.Username,
        u.Email,
        u.DisplayName,
        u.CustomSlug,
        u.CollectionTitle,
        u.CollectionSubtitle,
        ThemePalettes.Normalize(u.ThemePalette),
        u.Role);
}

public sealed record UserPublicProfileDto(
    string DisplayName,
    string CustomSlug,
    string CollectionTitle,
    string? CollectionSubtitle,
    string ThemePalette)
{
    public static UserPublicProfileDto FromEntity(AppUser u) => new(
        u.DisplayName,
        u.CustomSlug,
        string.IsNullOrWhiteSpace(u.CollectionTitle) ? $"Ludoteca de {u.DisplayName}" : u.CollectionTitle,
        u.CollectionSubtitle,
        ThemePalettes.Normalize(u.ThemePalette));
}

public sealed record DirectoryUserDto(
    string CustomSlug,
    string DisplayName,
    string CollectionTitle,
    string? CollectionSubtitle,
    string ThemePalette,
    int VisibleGamesCount,
    int PublicGamesCount);

public sealed record LoginRequest(
    [Required, StringLength(160)] string Username,
    [Required, StringLength(200)] string Password);

public sealed record LoginResponse(
    string Token,
    string Username,
    DateTime ExpiresAtUtc,
    UserProfileDto User);

public sealed record RegisterRequest(
    [Required, StringLength(20)] string InviteCode,
    [Required, StringLength(80, MinimumLength = 2)] string Username,
    [EmailAddress, StringLength(160)] string? Email,
    [Required, StringLength(100, MinimumLength = 1)] string DisplayName,
    [Required, StringLength(48, MinimumLength = 2)] string CustomSlug,
    [Required, StringLength(200, MinimumLength = 6)] string Password,
    [StringLength(32)] string? ThemePalette = null);

public sealed record InvitePreviewDto(
    string Code,
    string? RecipientEmail,
    DateTime ExpiresAtUtc,
    bool Valid,
    string? Message);

public sealed record UpdateProfileRequest(
    [Required, StringLength(100, MinimumLength = 1)] string DisplayName,
    [Required, StringLength(48, MinimumLength = 2)] string CustomSlug,
    [EmailAddress, StringLength(160)] string? Email,
    [StringLength(120)] string? CollectionTitle,
    [StringLength(260)] string? CollectionSubtitle,
    [StringLength(32)] string? ThemePalette = null);

public sealed record ChangePasswordRequest(
    [Required, StringLength(200)] string CurrentPassword,
    [Required, StringLength(200, MinimumLength = 6)] string NewPassword);

public sealed record CreateInviteRequest(
    [EmailAddress, StringLength(160)] string? RecipientEmail,
    [StringLength(200)] string? Note,
    bool SendEmail = false);

public sealed record InviteDto(
    Guid Id,
    string Code,
    string? RecipientEmail,
    string? Note,
    string Status,
    DateTime CreatedAtUtc,
    DateTime ExpiresAtUtc,
    DateTime? UsedAtUtc,
    string? UsedByUsername,
    DateTime? RevokedAtUtc,
    string RegisterUrl);

public sealed record CreateInviteResponse(
    InviteDto Invite,
    bool EmailSent,
    string? EmailWarning);

public sealed record AdminUserSummaryDto(
    Guid Id,
    string Username,
    string DisplayName,
    string CustomSlug,
    string? Email,
    string Role,
    int GamesCount,
    DateTime CreatedAtUtc);

public sealed record CreateApiTokenRequest(
    [Required, StringLength(80, MinimumLength = 1)] string Name);

public sealed record ApiTokenDto(
    Guid Id,
    string Name,
    string TokenPrefix,
    DateTime CreatedAtUtc,
    DateTime? LastUsedAtUtc);

public sealed record CreateApiTokenResponse(
    ApiTokenDto Token,
    string PlainTextToken);
