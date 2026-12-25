using System.Security.Claims;
using JuegosMesa.Api.Domain;

namespace JuegosMesa.Api.Services;

public static class ClaimsPrincipalExtensions
{
    public static Guid? GetUserId(this ClaimsPrincipal? principal)
    {
        var raw = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static bool IsSuperAdmin(this ClaimsPrincipal? principal) =>
        string.Equals(principal?.FindFirstValue(ClaimTypes.Role), UserRoles.SuperAdmin, StringComparison.Ordinal);

    public static string? GetAuthMethod(this ClaimsPrincipal? principal) =>
        principal?.FindFirstValue("auth_method");
}
