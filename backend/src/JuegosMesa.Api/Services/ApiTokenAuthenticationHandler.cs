using System.Security.Claims;
using System.Text.Encodings.Web;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace JuegosMesa.Api.Services;

public sealed class ApiTokenAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    JuegosMesaDbContext db)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "ApiToken";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var rawToken = ExtractApiToken(Request);
        if (string.IsNullOrWhiteSpace(rawToken))
            return AuthenticateResult.NoResult();

        var hash = ApiTokenService.HashToken(rawToken);
        var tokenEntity = await db.ApiTokens
            .FirstOrDefaultAsync(t => t.TokenHash == hash && t.RevokedAtUtc == null, Context.RequestAborted);

        if (tokenEntity is null)
            return AuthenticateResult.Fail("API token inválido o revocado.");

        var user = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == tokenEntity.UserId, Context.RequestAborted);

        if (user is null)
            return AuthenticateResult.Fail("Usuario asociado al token no encontrado.");

        tokenEntity.LastUsedAtUtc = DateTime.UtcNow;
        try
        {
            await db.SaveChangesAsync(Context.RequestAborted);
        }
        catch
        {
            // Non-blocking audit update
        }

        // Los API tokens operan siempre con rol de usuario sobre su propia biblioteca (nunca SuperAdmin)
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim(ClaimTypes.Role, UserRoles.User),
            new Claim("custom_slug", user.CustomSlug),
            new Claim("auth_method", "api_token")
        };

        var identity = new ClaimsIdentity(claims, SchemeName);
        var principal = new ClaimsPrincipal(identity);
        var ticket = new AuthenticationTicket(principal, SchemeName);
        return AuthenticateResult.Success(ticket);
    }

    public static string? ExtractApiToken(HttpRequest request)
    {
        if (request.Headers.TryGetValue("X-Api-Key", out var apiKeyHeader))
        {
            var val = apiKeyHeader.ToString().Trim();
            if (!string.IsNullOrWhiteSpace(val))
                return val;
        }

        if (request.Headers.TryGetValue("Authorization", out var authHeader))
        {
            var raw = authHeader.ToString().Trim();
            if (raw.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                var token = raw["Bearer ".Length..].Trim();
                if (token.StartsWith(ApiTokenService.TokenPrefixMarker, StringComparison.Ordinal))
                    return token;
            }
        }

        return null;
    }
}
