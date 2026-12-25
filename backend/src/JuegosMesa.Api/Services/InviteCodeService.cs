using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace JuegosMesa.Api.Services;

public static partial class InviteCodeService
{
    private const string Letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    [GeneratedRegex("^[A-Z]{4}-[A-Z]{4}$", RegexOptions.Compiled)]
    private static partial Regex ValidCodeRegex();

    public static string GenerateCode()
    {
        Span<char> chars = stackalloc char[9];
        Span<byte> randomBytes = stackalloc byte[8];
        RandomNumberGenerator.Fill(randomBytes);

        for (var i = 0; i < 4; i++)
            chars[i] = Letters[randomBytes[i] % Letters.Length];
        chars[4] = '-';
        for (var i = 0; i < 4; i++)
            chars[5 + i] = Letters[randomBytes[4 + i] % Letters.Length];

        return new string(chars);
    }

    public static string NormalizeCode(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return string.Empty;

        var cleaned = raw.Trim().ToUpperInvariant().Replace(" ", "");
        if (cleaned.Length == 8 && cleaned.All(c => c is >= 'A' and <= 'Z'))
            return $"{cleaned[..4]}-{cleaned[4..]}";

        return cleaned;
    }

    public static bool IsValidFormat(string normalizedCode) => ValidCodeRegex().IsMatch(normalizedCode);
}
