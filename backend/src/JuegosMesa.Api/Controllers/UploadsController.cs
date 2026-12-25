using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JuegosMesa.Api.Controllers;

[ApiController]
[Route("api/uploads")]
[Route("api/v1/uploads")]
[Authorize]
public sealed class UploadsController(CoverStorageService storage, IHttpClientFactory httpClientFactory) : ControllerBase
{
    [HttpPost("cover")]
    [RequestSizeLimit(26 * 1024 * 1024)]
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

    [HttpPost("cover-from-url")]
    public async Task<IActionResult> UploadCoverFromUrl([FromBody] CoverFromUrlRequest request, CancellationToken ct)
    {
        var http = httpClientFactory.CreateClient("CoverDownloader");
        var (ok, url, error) = await storage.SaveCoverFromUrlAsync(http, request.Url, request.NameHint, ct);
        if (!ok)
            return BadRequest(new { message = error });

        return Ok(new { url });
    }
}
