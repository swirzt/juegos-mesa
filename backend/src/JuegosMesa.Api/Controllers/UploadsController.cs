using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/uploads")]
[Authorize]
public sealed class UploadsController(CoverStorageService storage) : ControllerBase
{
    [HttpPost("cover")]
    [RequestSizeLimit(9 * 1024 * 1024)]
    public async Task<IActionResult> UploadCover(
        [FromForm] IFormFile file,
        [FromForm] string? nameHint,
        CancellationToken ct)
    {
        var (ok, url, error) = await storage.SaveCoverAsync(file, nameHint, ct);
        if (!ok)
            return BadRequest(new { message = error });

        return Ok(new { url });
    }
}
