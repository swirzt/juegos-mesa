using JuegosMesa.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/health")]
public sealed class HealthController(JuegosMesaDbContext db, IConfiguration configuration) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var count = await db.BoardGames.CountAsync(ct);
        return Ok(new
        {
            status = "ok",
            gamesCount = count,
            version = configuration["APP_VERSION"] ?? "dev",
            commit = configuration["APP_COMMIT"] ?? "local",
            builtAt = configuration["APP_BUILT_AT"] ?? ""
        });
    }
}
