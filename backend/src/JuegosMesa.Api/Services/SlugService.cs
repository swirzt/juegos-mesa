using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace JuegosMesa.Api.Services;

public static partial class SlugService
{
    [GeneratedRegex("[^a-z0-9]+", RegexOptions.Compiled)]
    private static partial Regex NonAlphaNumericRegex();

    [GeneratedRegex("^[a-z0-9][a-z0-9_-]{0,46}[a-z0-9]$", RegexOptions.Compiled)]
    private static partial Regex ValidUserSlugRegex();

    private static readonly HashSet<string> ReservedUserSlugs = new(StringComparer.OrdinalIgnoreCase)
    {
        "api", "uploads", "assets", "login", "logout", "register", "registro",
        "invite", "invites", "invitaciones", "settings", "ajustes", "admin",
        "community", "comunidad", "explore", "explorar", "developer", "developers",
        "docs", "health", "me", "profile", "perfil", "users", "usuarios",
        "u", "v1", "swagger", "scalar", "openapi", "static", "public",
        "favicon", "robots", "sitemap", "catalog", "games", "bgg"
    };

    public static string Slugify(string input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return "juego";

        var normalized = input.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category != UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(ch));
        }

        var slug = NonAlphaNumericRegex().Replace(sb.ToString(), "-").Trim('-');
        return string.IsNullOrWhiteSpace(slug) ? "juego" : slug[..Math.Min(slug.Length, 140)];
    }

    public static string NormalizeUserSlug(string input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        var normalized = input.Trim().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category == UnicodeCategory.NonSpacingMark)
                continue;

            var lower = char.ToLowerInvariant(ch);
            if ((lower >= 'a' && lower <= 'z') || (lower >= '0' && lower <= '9') || lower == '-' || lower == '_')
                sb.Append(lower);
            else if (char.IsWhiteSpace(lower))
                sb.Append('-');
        }

        return sb.ToString().Trim('-', '_');
    }

    public static (bool Valid, string? Error) ValidateUserSlug(string slug)
    {
        if (string.IsNullOrWhiteSpace(slug))
            return (false, "La URL personalizada no puede estar vacía.");

        if (slug.Length < 2 || slug.Length > 48)
            return (false, "La URL personalizada debe tener entre 2 y 48 caracteres.");

        if (!ValidUserSlugRegex().IsMatch(slug))
            return (false, "Usá solo letras minúsculas, números, guiones (-) o guiones bajos (_), empezando y terminando con letra o número.");

        if (ReservedUserSlugs.Contains(slug))
            return (false, $"La URL '{slug}' está reservada por el sistema. Elegí otra.");

        return (true, null);
    }
}
