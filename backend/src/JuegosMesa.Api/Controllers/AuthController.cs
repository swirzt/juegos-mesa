using System.Text.RegularExpressions;
using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed partial class AuthController(
    JuegosMesaDbContext db,
    IPasswordHasher<AppUser> passwordHasher,
    JwtTokenService jwtTokenService) : ControllerBase
{
    [GeneratedRegex("^[a-z0-9._-]{2,60}$", RegexOptions.Compiled)]
    private static partial Regex ValidUsernameRegex();

    [HttpPost("login")]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var identifier = request.Username.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(
            x => x.Username == identifier || (x.Email != null && x.Email == identifier),
            ct);

        if (user is null)
            return Unauthorized(new { message = "Usuario o contraseña incorrectos." });

        var verification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
        if (verification == PasswordVerificationResult.Failed)
            return Unauthorized(new { message = "Usuario o contraseña incorrectos." });

        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
            user.UpdatedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
        }

        var (token, expires) = jwtTokenService.CreateToken(user);
        return Ok(new LoginResponse(token, user.Username, expires, UserProfileDto.FromEntity(user)));
    }

    [HttpGet("invite/{code}")]
    public async Task<ActionResult<InvitePreviewDto>> PreviewInvite(string code, CancellationToken ct)
    {
        var normalized = InviteCodeService.NormalizeCode(code);
        if (!InviteCodeService.IsValidFormat(normalized))
        {
            return Ok(new InvitePreviewDto(
                normalized,
                null,
                DateTime.MinValue,
                false,
                "El código debe tener 8 letras separadas por un guión (ej. ABCD-EFGH)."));
        }

        var invite = await db.InviteTokens.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Code == normalized, ct);

        if (invite is null)
            return Ok(new InvitePreviewDto(normalized, null, DateTime.MinValue, false, "Código de invitación inválido."));

        var now = DateTime.UtcNow;
        if (invite.RevokedAtUtc.HasValue)
            return Ok(new InvitePreviewDto(normalized, invite.RecipientEmail, invite.ExpiresAtUtc, false, "Esta invitación fue revocada."));
        if (invite.UsedAtUtc.HasValue)
            return Ok(new InvitePreviewDto(normalized, invite.RecipientEmail, invite.ExpiresAtUtc, false, "Esta invitación ya fue utilizada."));
        if (invite.ExpiresAtUtc <= now)
            return Ok(new InvitePreviewDto(normalized, invite.RecipientEmail, invite.ExpiresAtUtc, false, "Esta invitación venció (duraba 7 días)."));

        return Ok(new InvitePreviewDto(invite.Code, invite.RecipientEmail, invite.ExpiresAtUtc, true, null));
    }

    [HttpPost("register")]
    public async Task<ActionResult<LoginResponse>> Register([FromBody] RegisterRequest request, CancellationToken ct)
    {
        var normalizedCode = InviteCodeService.NormalizeCode(request.InviteCode);
        if (!InviteCodeService.IsValidFormat(normalizedCode))
            return BadRequest(new { message = "El código de invitación debe tener 8 letras separadas por un guión (ej. ABCD-EFGH)." });

        var invite = await db.InviteTokens.FirstOrDefaultAsync(x => x.Code == normalizedCode, ct);
        var now = DateTime.UtcNow;
        if (invite is null)
            return BadRequest(new { message = "Código de invitación inválido." });
        if (invite.RevokedAtUtc.HasValue)
            return BadRequest(new { message = "Esta invitación fue revocada." });
        if (invite.UsedAtUtc.HasValue)
            return BadRequest(new { message = "Esta invitación ya fue utilizada." });
        if (invite.ExpiresAtUtc <= now)
            return BadRequest(new { message = "Esta invitación venció (duraba 7 días)." });

        var username = request.Username.Trim().ToLowerInvariant();
        if (!ValidUsernameRegex().IsMatch(username))
            return BadRequest(new { message = "El usuario solo puede contener letras minúsculas, números, puntos, guiones o guiones bajos." });

        var customSlug = SlugService.NormalizeUserSlug(request.CustomSlug);
        var (slugValid, slugErr) = SlugService.ValidateUserSlug(customSlug);
        if (!slugValid)
            return BadRequest(new { message = slugErr });

        var email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim().ToLowerInvariant();
        var displayName = request.DisplayName.Trim();
        if (string.IsNullOrWhiteSpace(displayName))
            return BadRequest(new { message = "Ingresá tu nombre visible." });

        if (await db.Users.AnyAsync(u => u.Username == username, ct))
            return Conflict(new { message = "Ese nombre de usuario ya está en uso." });

        if (await db.Users.AnyAsync(u => u.CustomSlug == customSlug, ct))
            return Conflict(new { message = $"La URL personalizada '/{customSlug}' ya está tomada. Elegí otra." });

        if (email is not null && await db.Users.AnyAsync(u => u.Email == email, ct))
            return Conflict(new { message = "Ya existe una cuenta registrada con ese correo." });

        var user = new AppUser
        {
            Id = Guid.NewGuid(),
            Username = username,
            Email = email,
            DisplayName = displayName,
            CustomSlug = customSlug,
            CollectionTitle = $"Ludoteca de {displayName}",
            ThemePalette = ThemePalettes.Normalize(request.ThemePalette),
            Role = UserRoles.User,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);

        invite.UsedAtUtc = now;
        invite.UsedByUserId = user.Id;

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        var (token, expires) = jwtTokenService.CreateToken(user);
        return Created($"/{user.CustomSlug}", new LoginResponse(token, user.Username, expires, UserProfileDto.FromEntity(user)));
    }

    [HttpGet("check-slug/{slug}")]
    public async Task<IActionResult> CheckSlug(string slug, CancellationToken ct)
    {
        var normalized = SlugService.NormalizeUserSlug(slug);
        var (valid, error) = SlugService.ValidateUserSlug(normalized);
        if (!valid)
            return Ok(new { slug = normalized, available = false, message = error });

        var currentUserId = User.GetUserId();
        var taken = await db.Users.AnyAsync(
            u => u.CustomSlug == normalized && (!currentUserId.HasValue || u.Id != currentUserId.Value),
            ct);

        return Ok(new
        {
            slug = normalized,
            available = !taken,
            message = taken ? $"La URL '/{normalized}' ya está ocupada." : null
        });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId.Value, ct);
        if (user is null)
            return Unauthorized();

        return Ok(new
        {
            username = user.Username,
            authenticated = true,
            user = UserProfileDto.FromEntity(user)
        });
    }

    [Authorize(Policy = "WebSessionOnly")]
    [HttpPut("profile")]
    public async Task<ActionResult<UserProfileDto>> UpdateProfile([FromBody] UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId.Value, ct);
        if (user is null)
            return Unauthorized();

        var customSlug = SlugService.NormalizeUserSlug(request.CustomSlug);
        var (slugValid, slugErr) = SlugService.ValidateUserSlug(customSlug);
        if (!slugValid)
            return BadRequest(new { message = slugErr });

        if (!string.Equals(user.CustomSlug, customSlug, StringComparison.OrdinalIgnoreCase)
            && await db.Users.AnyAsync(u => u.CustomSlug == customSlug && u.Id != user.Id, ct))
        {
            return Conflict(new { message = $"La URL personalizada '/{customSlug}' ya está tomada." });
        }

        var email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim().ToLowerInvariant();
        if (email is not null
            && !string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase)
            && await db.Users.AnyAsync(u => u.Email == email && u.Id != user.Id, ct))
        {
            return Conflict(new { message = "Ese correo ya está asociado a otra cuenta." });
        }

        user.DisplayName = request.DisplayName.Trim();
        user.CustomSlug = customSlug;
        user.Email = email;
        user.CollectionTitle = string.IsNullOrWhiteSpace(request.CollectionTitle) ? null : request.CollectionTitle.Trim();
        user.CollectionSubtitle = string.IsNullOrWhiteSpace(request.CollectionSubtitle) ? null : request.CollectionSubtitle.Trim();
        if (!string.IsNullOrWhiteSpace(request.ThemePalette))
            user.ThemePalette = ThemePalettes.Normalize(request.ThemePalette);
        user.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Ok(UserProfileDto.FromEntity(user));
    }

    [Authorize(Policy = "WebSessionOnly")]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId.Value, ct);
        if (user is null)
            return Unauthorized();

        var verification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword);
        if (verification == PasswordVerificationResult.Failed)
            return BadRequest(new { message = "La contraseña actual es incorrecta." });

        user.PasswordHash = passwordHasher.HashPassword(user, request.NewPassword);
        user.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(new { message = "Contraseña actualizada correctamente." });
    }
}
