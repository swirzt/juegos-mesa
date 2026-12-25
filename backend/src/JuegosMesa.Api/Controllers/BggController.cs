using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/bgg")]
[Route("api/v1/bgg")]
[Authorize]
public sealed class BggController(BggLookupService bgg) : ControllerBase
{
    [HttpGet("search")]
    public async Task<ActionResult<List<BggSearchHitDto>>> Search([FromQuery] string q, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(q))
            return Ok(new List<BggSearchHitDto>());

        var hits = await bgg.SearchAsync(q, ct);
        return Ok(hits);
    }

    [HttpGet("game/{bggId:int}")]
    public async Task<ActionResult<BggGameDetailDto>> Detail(int bggId, CancellationToken ct)
    {
        if (bggId <= 0)
            return BadRequest(new { message = "ID de BoardGameGeek inválido." });

        var detail = await bgg.GetGameDetailAsync(bggId, ct);
        return detail is null
            ? NotFound(new { message = "No se encontró ese juego en BoardGameGeek." })
            : Ok(detail);
    }
}
