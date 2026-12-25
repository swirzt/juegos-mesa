using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using JuegosMesa.Api.Domain;
using Microsoft.IdentityModel.Tokens;

namespace JuegosMesa.Api.Services;

public sealed class JwtTokenService(IConfiguration configuration)
{
    public (string Token, DateTime ExpiresAtUtc) CreateToken(AppUser user)
    {
        var key = configuration["Jwt:Key"] ?? "DEV_ONLY_CHANGE_IN_PRODUCTION_MIN_32_CHARS_KEY!";
        var issuer = configuration["Jwt:Issuer"] ?? "juegos-mesa-api";
        var audience = configuration["Jwt:Audience"] ?? "juegos-mesa-web";
        var expiryDays = configuration.GetValue("Jwt:ExpiryDays", 30);

        var expires = DateTime.UtcNow.AddDays(expiryDays);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim(ClaimTypes.Role, user.Role),
            new Claim("custom_slug", user.CustomSlug),
            new Claim("auth_method", "jwt"),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: expires,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}
