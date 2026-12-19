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

    private static readonly HashSet<string> RetiredExpansionSlugs = new(StringComparer.OrdinalIgnoreCase)
    {
        "catan-ciudades-y-caballeros",
        "melomano-vol-1"
    };

    public async Task InitializeAsync(CancellationToken ct = default)
    {
        if (configuration.GetValue("Database:AutoEnsureCreated", true))
        {
            await db.Database.EnsureCreatedAsync(ct);
            if (db.Database.IsRelational())
            {
                await db.Database.ExecuteSqlRawAsync(
                    """ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "BggId" integer NULL;""",
                    ct);
            }
        }

        // Copiar portadas iniciales (y nuevas portadas de expansiones) al volumen persistente sin pisar modificadas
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

        // Sembrar catálogo inicial si la tabla está vacía; si ya existe (ej. v0.1.0), aplicar upgrade automático v0.2.0 una vez
        if (configuration.GetValue("Database:AutoSeedGames", true))
        {
            if (!await db.BoardGames.AnyAsync(ct))
            {
                await SeedFreshCatalogAsync(ct);
            }
            else if (configuration.GetValue("Database:AutoUpgradeCatalog", true))
            {
                await ApplySeedUpgradesAsync(force: false, ct);
            }
        }
    }

    private async Task SeedFreshCatalogAsync(CancellationToken ct)
    {
        var items = await LoadSeedItemsAsync(ct);
        if (items.Count == 0)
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
            Expansions = item.Expansions ?? [],
            Description = item.Description?.Trim() ?? string.Empty,
            ImageUrl = item.ImageUrl,
            BggId = item.BggId,
            IsFavorite = false,
            PlayCount = 0,
            CreatedAtUtc = now.AddSeconds(idx),
            UpdatedAtUtc = now.AddSeconds(idx)
        }).ToList();

        db.BoardGames.AddRange(entities);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Se sembraron {Count} juegos iniciales desde seed-games.json.", entities.Count);
    }

    /// <summary>
    /// Actualiza en forma idempotente instalaciones existentes de v0.1.0 hacia v0.2.0:
    /// corrige tildes, 3 descripciones de Maldón, duraciones verificadas y migra Catan Ciudades y Caballeros + Melómano Vol 1
    /// a expansiones enriquecidas, preservando favoritos, partidas, notas, portadas editadas y juegos nuevos.
    /// </summary>
    public async Task<int> ApplySeedUpgradesAsync(bool force, CancellationToken ct = default)
    {
        var existingGames = await db.BoardGames.ToListAsync(ct);
        if (existingGames.Count == 0)
            return 0;

        var needsV02Upgrade = force
            || existingGames.Any(g => RetiredExpansionSlugs.Contains(g.Slug))
            || existingGames.Any(g => g.DurationEstimated)
            || existingGames.Any(g => g.Slug == "figo" && g.Description.Contains("futbolera", StringComparison.OrdinalIgnoreCase));

        if (!needsV02Upgrade)
            return 0;

        var seedItems = await LoadSeedItemsAsync(ct);
        if (seedItems.Count == 0)
            return 0;

        var seedBySlug = seedItems.ToDictionary(x => x.Slug ?? SlugService.Slugify(x.Name), StringComparer.OrdinalIgnoreCase);
        var updatedCount = 0;

        // 1. Retirar filas que pasaron a ser expansiones ricas dentro de su juego base
        var retiredRows = existingGames.Where(g => RetiredExpansionSlugs.Contains(g.Slug)).ToList();
        foreach (var row in retiredRows)
        {
            db.BoardGames.Remove(row);
            updatedCount++;
        }

        // 2. Actualizar juegos existentes que matchean con el seed (por slug)
        foreach (var game in existingGames)
        {
            if (RetiredExpansionSlugs.Contains(game.Slug))
                continue;
            if (!seedBySlug.TryGetValue(game.Slug, out var seed))
                continue;

            var changed = false;

            if (!string.Equals(game.Name, seed.Name, StringComparison.Ordinal))
            {
                game.Name = seed.Name;
                changed = true;
            }

            if (game.DurationEstimated && seed.DurationMinutes.HasValue)
            {
                game.DurationMinutes = seed.DurationMinutes;
                game.DurationEstimated = false;
                changed = true;
            }

            if (seed.Slug is "figo" or "count-up" or "masomenos"
                || string.IsNullOrWhiteSpace(game.Description))
            {
                if (!string.Equals(game.Description, seed.Description, StringComparison.Ordinal))
                {
                    game.Description = seed.Description ?? game.Description;
                    changed = true;
                }
            }

            if (seed.Expansions is { Count: > 0 })
            {
                var merged = MergeRichExpansions(game.Expansions, seed.Expansions);
                if (JsonSerializer.Serialize(merged, JsonOptions) != JsonSerializer.Serialize(game.Expansions, JsonOptions))
                {
                    game.Expansions = merged;
                    changed = true;
                }
            }

            if (!game.BggId.HasValue && seed.BggId.HasValue)
            {
                game.BggId = seed.BggId;
                changed = true;
            }

            if (changed)
            {
                game.UpdatedAtUtc = DateTime.UtcNow;
                updatedCount++;
            }
        }

        if (updatedCount > 0)
        {
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Actualización de catálogo v0.2 aplicada sobre {Count} registros.", updatedCount);
        }

        return updatedCount;
    }

    private static readonly Dictionary<string, string> LegacyExpansionAliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Imploding"] = "Imploding Kittens",
        ["Streaking"] = "Streaking Kittens",
        ["Barking"] = "Barking Kittens",
        ["2"] = "Edición 2",
        ["3"] = "Edición 3"
    };

    private static List<GameExpansion> MergeRichExpansions(
        List<GameExpansion> current,
        List<GameExpansion> seedExpansions)
    {
        var result = new List<GameExpansion>();
        var seedByName = seedExpansions.ToDictionary(e => e.Name, StringComparer.OrdinalIgnoreCase);
        var added = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // Enriquecer las existentes que solo tenían nombre o datos incompletos
        foreach (var cur in current)
        {
            var lookupName = seedByName.ContainsKey(cur.Name)
                ? cur.Name
                : (LegacyExpansionAliases.TryGetValue(cur.Name, out var aliased) && seedByName.ContainsKey(aliased)
                    ? aliased
                    : cur.Name);

            if (seedByName.TryGetValue(lookupName, out var s))
            {
                if (!added.Add(s.Name))
                    continue;
                result.Add(new GameExpansion
                {
                    Name = s.Name,
                    Summary = string.IsNullOrWhiteSpace(cur.Summary) ? s.Summary : cur.Summary,
                    ImageUrl = string.IsNullOrWhiteSpace(cur.ImageUrl) ? s.ImageUrl : cur.ImageUrl,
                    AddsPlayers = cur.AddsPlayers || s.AddsPlayers,
                    NewMaxPlayers = cur.NewMaxPlayers ?? s.NewMaxPlayers,
                    Difficulty = string.IsNullOrWhiteSpace(cur.Difficulty) ? s.Difficulty : cur.Difficulty,
                    MinAge = cur.MinAge ?? s.MinAge,
                    DurationMinutes = cur.DurationMinutes ?? s.DurationMinutes
                });
            }
            else if (added.Add(cur.Name))
            {
                result.Add(cur);
            }
        }

        // Agregar expansiones nuevas del seed (como Ciudades y Caballeros en Catan o Vol. 1 en Melómano)
        foreach (var s in seedExpansions)
        {
            if (added.Add(s.Name))
                result.Add(s);
        }

        return result;
    }

    private async Task<List<SeedGameItem>> LoadSeedItemsAsync(CancellationToken ct)
    {
        var seedFile = Path.Combine(AppContext.BaseDirectory, "Seed", "seed-games.json");
        if (!File.Exists(seedFile))
            seedFile = Path.Combine(environment.ContentRootPath, "Seed", "seed-games.json");

        if (!File.Exists(seedFile))
        {
            logger.LogWarning("No se encontró seed-games.json en {Path}.", seedFile);
            return [];
        }

        await using var stream = File.OpenRead(seedFile);
        return await JsonSerializer.DeserializeAsync<List<SeedGameItem>>(stream, JsonOptions, ct) ?? [];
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
        public List<GameExpansion>? Expansions { get; set; }
        public string? Description { get; set; }
        public string? ImageUrl { get; set; }
        public int? BggId { get; set; }
    }
}
