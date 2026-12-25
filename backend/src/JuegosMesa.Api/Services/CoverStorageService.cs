using System.Net;
using System.Net.Sockets;

namespace JuegosMesa.Api.Services;

public sealed class CoverStorageService
{
    private const long MaxBytes = 25 * 1024 * 1024; // 25 MB
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".avif"
    };

    public string UploadsRoot { get; }
    public string CoversDirectory { get; }

    public CoverStorageService(IConfiguration configuration, IHostEnvironment environment)
    {
        var configured = configuration["Storage:UploadsPath"];
        UploadsRoot = string.IsNullOrWhiteSpace(configured)
            ? Path.Combine(environment.ContentRootPath, "uploads")
            : configured;
        CoversDirectory = Path.Combine(UploadsRoot, "covers");
        Directory.CreateDirectory(CoversDirectory);
    }

    public void EnsureSeedCoversCopied(string seedCoversPath, ILogger logger)
    {
        if (!Directory.Exists(seedCoversPath))
            return;

        Directory.CreateDirectory(CoversDirectory);
        var copied = 0;
        foreach (var srcFile in Directory.EnumerateFiles(seedCoversPath))
        {
            var fileName = Path.GetFileName(srcFile);
            var destFile = Path.Combine(CoversDirectory, fileName);
            if (!File.Exists(destFile))
            {
                File.Copy(srcFile, destFile, overwrite: false);
                copied++;
            }
        }

        if (copied > 0)
            logger.LogInformation("Se copiaron {Count} portadas iniciales a {Dir}.", copied, CoversDirectory);
    }

    public async Task<(bool Ok, string? Url, string? Error)> SaveCoverAsync(
        IFormFile file,
        string? nameHint,
        CancellationToken ct)
    {
        if (file.Length <= 0)
            return (false, null, "El archivo está vacío.");

        if (file.Length > MaxBytes)
            return (false, null, "La imagen supera el máximo permitido de 25 MB.");

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
            return (false, null, "Formato no soportado. Usá JPG, PNG, WebP o AVIF.");

        await using var ms = new MemoryStream((int)Math.Min(file.Length, MaxBytes));
        await file.CopyToAsync(ms, ct);
        return await SaveImageBytesAsync(ms.ToArray(), nameHint ?? Path.GetFileNameWithoutExtension(file.FileName), ct);
    }

    public async Task<(bool Ok, string? Url, string? Error)> SaveCoverFromUrlAsync(
        HttpClient http,
        string rawUrl,
        string? nameHint,
        CancellationToken ct)
    {
        if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            return (false, null, "URL de imagen inválida.");
        }

        if (await IsPrivateOrLocalHostAsync(uri.Host, ct))
            return (false, null, "No se permite descargar imágenes desde direcciones locales o privadas.");

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, uri);
            using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!res.IsSuccessStatusCode)
                return (false, null, $"No se pudo descargar la imagen (HTTP {(int)res.StatusCode}).");

            if (res.Content.Headers.ContentLength is > MaxBytes)
                return (false, null, "La imagen remota supera el máximo de 25 MB.");

            await using var stream = await res.Content.ReadAsStreamAsync(ct);
            await using var ms = new MemoryStream();
            var buffer = new byte[16 * 1024];
            long total = 0;
            int read;
            while ((read = await stream.ReadAsync(buffer, ct)) > 0)
            {
                total += read;
                if (total > MaxBytes)
                    return (false, null, "La imagen remota supera el máximo de 25 MB.");
                await ms.WriteAsync(buffer.AsMemory(0, read), ct);
            }

            return await SaveImageBytesAsync(ms.ToArray(), nameHint ?? "cover", ct);
        }
        catch
        {
            return (false, null, "No se pudo descargar la imagen desde esa URL.");
        }
    }

    private async Task<(bool Ok, string? Url, string? Error)> SaveImageBytesAsync(
        byte[] bytes,
        string nameHint,
        CancellationToken ct)
    {
        var detectedExt = DetectImageExtension(bytes);
        if (detectedExt is null)
            return (false, null, "El archivo no parece ser una imagen válida (JPG, PNG, WebP o AVIF).");

        var slug = SlugService.Slugify(string.IsNullOrWhiteSpace(nameHint) ? "cover" : nameHint);
        var stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var fileName = $"{slug}-{stamp}{detectedExt}";
        var fullPath = Path.Combine(CoversDirectory, fileName);

        await File.WriteAllBytesAsync(fullPath, bytes, ct);
        return (true, $"/uploads/covers/{fileName}", null);
    }

    public void TryDeleteLocalCover(string? imageUrl)
    {
        if (string.IsNullOrWhiteSpace(imageUrl) || !imageUrl.StartsWith("/uploads/covers/", StringComparison.OrdinalIgnoreCase))
            return;

        var fileName = Path.GetFileName(imageUrl);
        if (string.IsNullOrWhiteSpace(fileName))
            return;

        var fullPath = Path.GetFullPath(Path.Combine(CoversDirectory, fileName));
        var allowedDir = Path.GetFullPath(CoversDirectory);
        if (!fullPath.StartsWith(allowedDir, StringComparison.Ordinal))
            return;

        try
        {
            if (File.Exists(fullPath))
                File.Delete(fullPath);
        }
        catch
        {
            // Best-effort cleanup
        }
    }

    private static async Task<bool> IsPrivateOrLocalHostAsync(string host, CancellationToken ct)
    {
        if (host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
            return true;

        try
        {
            var addresses = await Dns.GetHostAddressesAsync(host, ct);
            foreach (var addr in addresses)
            {
                if (IPAddress.IsLoopback(addr))
                    return true;
                var bytes = addr.GetAddressBytes();
                if (addr.AddressFamily == AddressFamily.InterNetwork)
                {
                    if (bytes[0] == 10
                        || (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)
                        || (bytes[0] == 192 && bytes[1] == 168)
                        || (bytes[0] == 169 && bytes[1] == 254)
                        || bytes[0] == 127
                        || bytes[0] == 0)
                        return true;
                }
                else if (addr.IsIPv6LinkLocal || addr.IsIPv6SiteLocal || addr.IsIPv6Multicast)
                {
                    return true;
                }
            }
            return false;
        }
        catch
        {
            return true;
        }
    }

    private static string? DetectImageExtension(ReadOnlySpan<byte> data)
    {
        if (data.Length < 12)
            return null;

        if (data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF)
            return ".jpg";

        if (data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47
            && data[4] == 0x0D && data[5] == 0x0A && data[6] == 0x1A && data[7] == 0x0A)
            return ".png";

        if (data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F'
            && data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P')
            return ".webp";

        if (data[4] == 'f' && data[5] == 't' && data[6] == 'y' && data[7] == 'p'
            && data[8] == 'a' && data[9] == 'v' && data[10] == 'i' && (data[11] == 'f' || data[11] == 's'))
            return ".avif";

        return null;
    }
}
