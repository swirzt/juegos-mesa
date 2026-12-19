using System.Text.Json;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Services;

public sealed class DatabaseInitializer(
    JuegosMesaDbContext db,
    CoverStorageService storage,
    IPasswordHasher<AdminUser> passwordHasher,
    IConfiguration configuration,
    IHostEnvironment environment,
    ILogger<DatabaseInitializer> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task InitializeAsync(CancellationToken ct = default)
    {
        if (configuration.GetValue("Database:AutoEnsureCreated", true))
        {
            await db.Database.EnsureCreatedAsync(ct);
        }

        // Copiar portadas iniciales al volumen persistente (sin pisar las modificadas)
        var seedCoversPath = Path.Combine(AppContext.BaseDirectory, "Seed", "covers");
        if (!Directory.Exists(seedCoversPath))
            seedCoversPath = Path.Combine(environment.ContentRootPath, "Seed", "covers");
        storage.EnsureSeedCoversCopied(seedCoversPath, logger);

        // Sembrar usuario admin inicial si todavía no existe ninguno
        if (!await db.AdminUsers.AnyAsync(ct))
        {
            var username = (configuration["Admin:Username"] ?? "admin").Trim().ToLowerInvariant();
            var password = configuration["Admin:Password"];
            if (string.IsNullOrWhiteSpace(password))
            {
                password = "admin1234";
                logger.LogWarning("Admin:Password no está configurado. Usando contraseña de desarrollo por defecto.");
            }

            var now = DateTime.UtcNow;
            var admin = new AdminUser
            {
                Id = Guid.NewGuid(),
                Username = username,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            admin.PasswordHash = passwordHasher.HashPassword(admin, password);
            db.AdminUsers.Add(admin);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Usuario administrador inicial '{Username}' creado.", username);
        }

        // Sembrar catálogo inicial de los 62 juegos si la tabla está vacía
        if (configuration.GetValue("Database:AutoSeedGames", true) && !await db.BoardGames.AnyAsync(ct))
        {
            var seedFile = Path.Combine(AppContext.BaseDirectory, "Seed", "seed-games.json");
            if (!File.Exists(seedFile))
                seedFile = Path.Combine(environment.ContentRootPath, "Seed", "seed-games.json");

            if (!File.Exists(seedFile))
            {
                logger.LogWarning("No se encontró seed-games.json en {Path}.", seedFile);
                return;
            }

            await using var stream = File.OpenRead(seedFile);
            var items = await JsonSerializer.DeserializeAsync<List<SeedGameItem>>(stream, JsonOptions, ct);
            if (items is null || items.Count == 0)
                return;

            var now = DateTime.UtcNow;
            var entities = items.Select((item, idx) => new BoardGame
            {
                Id = Guid.NewGuid(),
                Slug = string.IsNullOrWhiteSpace(item.Slug) ? SlugService.Slugify(item.Name) : item.Slug,
                Name = item.Name.Trim(),
                MinPlayers = Math.Max(1, item.MinPlayers),
                MaxPlayers = Math.Max(item.MinPlayers, item.MaxPlayers),
                UnlimitedPlayers = item.UnlimitedPlayers,
                Publisher = item.Publisher.Trim(),
                Moods = item.Moods?.Where(m => !string.IsNullOrWhiteSpace(m)).Select(m => m.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList() ?? [],
                MinAge = Math.Max(1, item.MinAge),
                DurationMinutes = item.DurationMinutes,
                DurationEstimated = item.DurationEstimated,
                Expansions = item.Expansions?.Where(e => !string.IsNullOrWhiteSpace(e)).Select(e => e.Trim()).ToList() ?? [],
                Description = item.Description?.Trim() ?? string.Empty,
                ImageUrl = item.ImageUrl,
                IsFavorite = false,
                PlayCount = 0,
                CreatedAtUtc = now.AddSeconds(idx),
                UpdatedAtUtc = now.AddSeconds(idx)
            }).ToList();

            db.BoardGames.AddRange(entities);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Se sembraron {Count} juegos iniciales desde seed-games.json.", entities.Count);
        }
    }

    private sealed class SeedGameItem
    {
        public string? Slug { get; set; }
        public string Name { get; set; } = string.Empty;
        public int MinPlayers { get; set; }
        public int MaxPlayers { get; set; }
        public bool UnlimitedPlayers { get; set; }
        public string Publisher { get; set; } = string.Empty;
        public List<string>? Moods { get; set; }
        public int MinAge { get; set; }
        public int? DurationMinutes { get; set; }
        public bool DurationEstimated { get; set; }
        public List<string>? Expansions { get; set; }
        public string? Description { get; set; }
        public string? ImageUrl { get; set; }
    }
}
