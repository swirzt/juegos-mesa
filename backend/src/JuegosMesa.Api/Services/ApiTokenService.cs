using System.Security.Cryptography;
using System.Text;

namespace JuegosMesa.Api.Services;

public static class ApiTokenService
{
    public const string TokenPrefixMarker = "jm_pat_";
    private const string Alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    public static (string PlainToken, string DisplayPrefix, string TokenHash) GenerateToken()
    {
        var sb = new StringBuilder(TokenPrefixMarker.Length + 36);
        sb.Append(TokenPrefixMarker);
        Span<byte> buf = stackalloc byte[36];
        RandomNumberGenerator.Fill(buf);
        for (var i = 0; i < buf.Length; i++)
        {
            sb.Append(Alphabet[buf[i] % Alphabet.Length]);
        }

        var plain = sb.ToString();
        var displayPrefix = plain[..Math.Min(15, plain.Length)] + "...";
        var hash = HashToken(plain);
        return (plain, displayPrefix, hash);
    }

    public static string HashToken(string plainToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(plainToken.Trim()));
        return Convert.ToHexStringLower(bytes);
    }
}
