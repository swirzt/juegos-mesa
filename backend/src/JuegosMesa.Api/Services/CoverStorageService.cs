namespace JuegosMesa.Api.Services;

public sealed class CoverStorageService
{
    private const long MaxBytes = 8 * 1024 * 1024; // 8 MB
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
            return (false, null, "La imagen supera el máximo permitido de 8 MB.");

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
            return (false, null, "Formato no soportado. Usá JPG, PNG, WebP o AVIF.");

        await using var ms = new MemoryStream((int)Math.Min(file.Length, MaxBytes));
        await file.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();

        var detectedExt = DetectImageExtension(bytes);
        if (detectedExt is null)
            return (false, null, "El archivo no parece ser una imagen válida.");

        var slug = SlugService.Slugify(string.IsNullOrWhiteSpace(nameHint)
            ? Path.GetFileNameWithoutExtension(file.FileName)
            : nameHint);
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

    private static string? DetectImageExtension(ReadOnlySpan<byte> data)
    {
        if (data.Length < 12)
            return null;

        // JPEG: FF D8 FF
        if (data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF)
            return ".jpg";

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47
            && data[4] == 0x0D && data[5] == 0x0A && data[6] == 0x1A && data[7] == 0x0A)
            return ".png";

        // WebP: RIFF....WEBP
        if (data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F'
            && data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P')
            return ".webp";

        // AVIF: ....ftypavif or ....ftypavis
        if (data[4] == 'f' && data[5] == 't' && data[6] == 'y' && data[7] == 'p'
            && data[8] == 'a' && data[9] == 'v' && data[10] == 'i' && (data[11] == 'f' || data[11] == 's'))
            return ".avif";

        return null;
    }
}
