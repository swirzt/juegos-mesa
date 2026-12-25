using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Policy = "WebSessionOnly", Roles = UserRoles.SuperAdmin)]
public sealed class InvitesController(
    JuegosMesaDbContext db,
    EmailService emailService,
    IConfiguration configuration) : ControllerBase
{
    [HttpGet("invites")]
    public async Task<IActionResult> ListInvites(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var invites = await db.InviteTokens
            .AsNoTracking()
            .OrderByDescending(i => i.CreatedAtUtc)
            .ToListAsync(ct);

        var usedUserIds = invites
            .Where(i => i.UsedByUserId.HasValue)
            .Select(i => i.UsedByUserId!.Value)
            .Distinct()
            .ToList();

        var usernamesById = usedUserIds.Count > 0
            ? await db.Users.AsNoTracking()
                .Where(u => usedUserIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.Username, ct)
            : new Dictionary<Guid, string>();

        var baseUrl = ResolvePublicBaseUrl();
        var items = invites.Select(i => new InviteDto(
            i.Id,
            i.Code,
            i.RecipientEmail,
            i.Note,
            i.GetStatus(now),
            i.CreatedAtUtc,
            i.ExpiresAtUtc,
            i.UsedAtUtc,
            i.UsedByUserId.HasValue && usernamesById.TryGetValue(i.UsedByUserId.Value, out var uName) ? uName : null,
            i.RevokedAtUtc,
            $"{baseUrl}/register?token={i.Code}")).ToList();

        return Ok(new
        {
            smtpConfigured = emailService.IsConfigured,
            invites = items
        });
    }

    [HttpPost("invites")]
    public async Task<ActionResult<CreateInviteResponse>> CreateInvite(
        [FromBody] CreateInviteRequest request,
        CancellationToken ct)
    {
        var adminId = User.GetUserId();
        if (!adminId.HasValue)
            return Unauthorized();

        var code = await GenerateUniqueCodeAsync(ct);
        var now = DateTime.UtcNow;
        var recipientEmail = string.IsNullOrWhiteSpace(request.RecipientEmail)
            ? null
            : request.RecipientEmail.Trim().ToLowerInvariant();

        var invite = new InviteToken
        {
            Id = Guid.NewGuid(),
            Code = code,
            RecipientEmail = recipientEmail,
            Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim(),
            CreatedByUserId = adminId.Value,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(7)
        };

        db.InviteTokens.Add(invite);
        await db.SaveChangesAsync(ct);

        var registerUrl = $"{ResolvePublicBaseUrl()}/register?token={invite.Code}";
        var emailSent = false;
        string? emailWarning = null;

        if (request.SendEmail)
        {
            if (string.IsNullOrWhiteSpace(recipientEmail))
            {
                emailWarning = "No se ingresó correo destino; el código se creó para compartir manualmente.";
            }
            else
            {
                var admin = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == adminId.Value, ct);
                var (sent, err) = await emailService.SendInviteEmailAsync(
                    recipientEmail,
                    invite.Code,
                    registerUrl,
                    admin?.DisplayName,
                    ct);
                emailSent = sent;
                emailWarning = err;
            }
        }

        var dto = new InviteDto(
            invite.Id,
            invite.Code,
            invite.RecipientEmail,
            invite.Note,
            invite.GetStatus(now),
            invite.CreatedAtUtc,
            invite.ExpiresAtUtc,
            null,
            null,
            null,
            registerUrl);

        return Created(string.Empty, new CreateInviteResponse(dto, emailSent, emailWarning));
    }

    [HttpDelete("invites/{id:guid}")]
    public async Task<IActionResult> RevokeInvite(Guid id, CancellationToken ct)
    {
        var invite = await db.InviteTokens.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invite is null)
            return NotFound();

        if (invite.UsedAtUtc.HasValue)
            return BadRequest(new { message = "No se puede revocar una invitación que ya fue usada." });

        invite.RevokedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("users")]
    public async Task<ActionResult<List<AdminUserSummaryDto>>> ListUsers(CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.CreatedAtUtc)
            .ToListAsync(ct);

        var counts = await db.BoardGames.AsNoTracking()
            .GroupBy(g => g.OwnerId)
            .Select(grp => new { OwnerId = grp.Key, Count = grp.Count() })
            .ToDictionaryAsync(x => x.OwnerId, x => x.Count, ct);

        return Ok(users.Select(u => new AdminUserSummaryDto(
            u.Id,
            u.Username,
            u.DisplayName,
            u.CustomSlug,
            u.Email,
            u.Role,
            counts.GetValueOrDefault(u.Id, 0),
            u.CreatedAtUtc)).ToList());
    }

    private async Task<string> GenerateUniqueCodeAsync(CancellationToken ct)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            var candidate = InviteCodeService.GenerateCode();
            if (!await db.InviteTokens.AnyAsync(i => i.Code == candidate, ct))
                return candidate;
        }
        throw new InvalidOperationException("No se pudo generar un código de invitación único.");
    }

    private string ResolvePublicBaseUrl()
    {
        var configured = configuration["App:PublicBaseUrl"]?.Trim().TrimEnd('/');
        if (!string.IsNullOrWhiteSpace(configured))
            return configured;

        var scheme = Request.Headers["X-Forwarded-Proto"].FirstOrDefault() ?? Request.Scheme;
        var host = Request.Headers["X-Forwarded-Host"].FirstOrDefault() ?? Request.Host.Value;
        return $"{scheme}://{host}";
    }
}
