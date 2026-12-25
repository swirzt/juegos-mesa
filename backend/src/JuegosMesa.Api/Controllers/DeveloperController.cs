using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/developer")]
[Authorize(Policy = "WebSessionOnly")]
public sealed class DeveloperController(JuegosMesaDbContext db) : ControllerBase
{
    [HttpGet("tokens")]
    public async Task<ActionResult<List<ApiTokenDto>>> ListTokens(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var tokens = await db.ApiTokens
            .AsNoTracking()
            .Where(t => t.UserId == userId.Value && t.RevokedAtUtc == null)
            .OrderByDescending(t => t.CreatedAtUtc)
            .Select(t => new ApiTokenDto(t.Id, t.Name, t.TokenPrefix, t.CreatedAtUtc, t.LastUsedAtUtc))
            .ToListAsync(ct);

        return Ok(tokens);
    }

    [HttpPost("tokens")]
    public async Task<ActionResult<CreateApiTokenResponse>> CreateToken(
        [FromBody] CreateApiTokenRequest request,
        CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var (plain, prefix, hash) = ApiTokenService.GenerateToken();
        var entity = new ApiToken
        {
            Id = Guid.NewGuid(),
            UserId = userId.Value,
            Name = request.Name.Trim(),
            TokenPrefix = prefix,
            TokenHash = hash,
            CreatedAtUtc = DateTime.UtcNow
        };

        db.ApiTokens.Add(entity);
        await db.SaveChangesAsync(ct);

        var dto = new ApiTokenDto(entity.Id, entity.Name, entity.TokenPrefix, entity.CreatedAtUtc, entity.LastUsedAtUtc);
        return Created(string.Empty, new CreateApiTokenResponse(dto, plain));
    }

    [HttpDelete("tokens/{id:guid}")]
    public async Task<IActionResult> RevokeToken(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();

        var token = await db.ApiTokens
            .FirstOrDefaultAsync(t => t.Id == id && t.UserId == userId.Value && t.RevokedAtUtc == null, ct);

        if (token is null)
            return NotFound();

        token.RevokedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
