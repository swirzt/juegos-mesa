using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace JuegosMesa.Api.Services;

public static partial class SlugService
{
    [GeneratedRegex("[^a-z0-9]+", RegexOptions.Compiled)]
    private static partial Regex NonAlphaNumericRegex();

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
}
