using System.Data;
using System.Text.Json;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace JuegosMesa.Api.Services;

public sealed class DatabaseInitializer(
    JuegosMesaDbContext db,
    CoverStorageService storage,
    IPasswordHasher<AppUser> passwordHasher,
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
        var defaultAdminSlug = SlugService.NormalizeUserSlug(configuration["Admin:Slug"] ?? "santi");
        if (!SlugService.ValidateUserSlug(defaultAdminSlug).Valid)
            defaultAdminSlug = "santi";
        var defaultAdminDisplayName = (configuration["Admin:DisplayName"] ?? "Santi").Trim();
        if (string.IsNullOrWhiteSpace(defaultAdminDisplayName))
            defaultAdminDisplayName = "Santi";

        if (configuration.GetValue("Database:AutoEnsureCreated", true))
        {
            await db.Database.EnsureCreatedAsync(ct);
            if (db.Database.IsRelational())
            {
                await ApplyRelationalSchemaUpgradesAsync(defaultAdminSlug, defaultAdminDisplayName, ct);
            }
        }

        // Copiar portadas iniciales (y nuevas portadas de expansiones) al volumen persistente sin pisar modificadas
        var seedCoversPath = Path.Combine(AppContext.BaseDirectory, "Seed", "covers");
        if (!Directory.Exists(seedCoversPath))
            seedCoversPath = Path.Combine(environment.ContentRootPath, "Seed", "covers");
        storage.EnsureSeedCoversCopied(seedCoversPath, logger);

        // Sembrar usuario SuperAdmin inicial si todavía no existe ningún usuario
        AppUser? primaryOwner = await db.Users
            .OrderBy(u => u.Role == UserRoles.SuperAdmin ? 0 : 1)
            .ThenBy(u => u.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

        if (primaryOwner is null)
        {
            var username = (configuration["Admin:Username"] ?? "admin").Trim().ToLowerInvariant();
            var password = configuration["Admin:Password"];
            if (string.IsNullOrWhiteSpace(password))
            {
                password = "admin1234";
                logger.LogWarning("Admin:Password no está configurado. Usando contraseña de desarrollo por defecto.");
            }

            var now = DateTime.UtcNow;
            primaryOwner = new AppUser
            {
                Id = Guid.NewGuid(),
                Username = username,
                DisplayName = defaultAdminDisplayName,
                CustomSlug = defaultAdminSlug,
                CollectionTitle = "Mis Juegos de Mesa",
                Role = UserRoles.SuperAdmin,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            primaryOwner.PasswordHash = passwordHasher.HashPassword(primaryOwner, password);
            db.Users.Add(primaryOwner);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Usuario SuperAdmin inicial '{Username}' creado con URL '/{Slug}'.", username, defaultAdminSlug);
        }

        // En instalaciones relacionales actualizadas desde v0.2.x, asignar OwnerId a los juegos preexistentes
        if (db.Database.IsRelational())
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""UPDATE "BoardGames" SET "OwnerId" = {primaryOwner.Id} WHERE "OwnerId" IS NULL;""",
                ct);
            await db.Database.ExecuteSqlRawAsync(
                """ALTER TABLE "BoardGames" ALTER COLUMN "OwnerId" SET NOT NULL;""",
                ct);
        }

        // Sembrar catálogo inicial si la tabla está vacía; si ya existe (ej. v0.1.0), aplicar upgrade automático v0.2.0 una vez
        if (configuration.GetValue("Database:AutoSeedGames", true))
        {
            if (!await db.BoardGames.AnyAsync(ct))
            {
                await SeedFreshCatalogAsync(primaryOwner.Id, ct);
            }
            else if (configuration.GetValue("Database:AutoUpgradeCatalog", true))
            {
                await ApplySeedUpgradesAsync(primaryOwner.Id, force: false, ct);
            }
        }
    }

    private async Task ApplyRelationalSchemaUpgradesAsync(
        string defaultAdminSlug,
        string defaultAdminDisplayName,
        CancellationToken ct)
    {
        await db.Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS "Users" (
                "Id" uuid NOT NULL,
                "Username" character varying(80) NOT NULL,
                "Email" character varying(160) NULL,
                "DisplayName" character varying(100) NOT NULL,
                "CustomSlug" character varying(60) NOT NULL,
                "CollectionTitle" character varying(120) NULL,
                "CollectionSubtitle" character varying(260) NULL,
                "ThemePalette" character varying(32) NOT NULL DEFAULT 'arcade',
                "PasswordHash" character varying(500) NOT NULL,
                "Role" character varying(32) NOT NULL DEFAULT 'User',
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                "UpdatedAtUtc" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_Users" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_Users_Username" ON "Users" ("Username");
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_Users_CustomSlug" ON "Users" ("CustomSlug");
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_Users_Email" ON "Users" ("Email") WHERE "Email" IS NOT NULL;
            ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "ThemePalette" character varying(32) NOT NULL DEFAULT 'arcade';

            CREATE TABLE IF NOT EXISTS "InviteTokens" (
                "Id" uuid NOT NULL,
                "Code" character varying(16) NOT NULL,
                "RecipientEmail" character varying(160) NULL,
                "Note" character varying(200) NULL,
                "CreatedByUserId" uuid NOT NULL,
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                "ExpiresAtUtc" timestamp with time zone NOT NULL,
                "UsedAtUtc" timestamp with time zone NULL,
                "UsedByUserId" uuid NULL,
                "RevokedAtUtc" timestamp with time zone NULL,
                CONSTRAINT "PK_InviteTokens" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_InviteTokens_Code" ON "InviteTokens" ("Code");

            CREATE TABLE IF NOT EXISTS "ApiTokens" (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(80) NOT NULL,
                "TokenPrefix" character varying(24) NOT NULL,
                "TokenHash" character varying(128) NOT NULL,
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                "LastUsedAtUtc" timestamp with time zone NULL,
                "RevokedAtUtc" timestamp with time zone NULL,
                CONSTRAINT "PK_ApiTokens" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_ApiTokens_TokenHash" ON "ApiTokens" ("TokenHash");
            CREATE INDEX IF NOT EXISTS "IX_ApiTokens_UserId" ON "ApiTokens" ("UserId");

            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "BggId" integer NULL;
            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "MaxDurationMinutes" integer NULL;
            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "OwnerId" uuid NULL;
            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "Visibility" integer NOT NULL DEFAULT 2;
            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "CopiedFromGameId" uuid NULL;
            ALTER TABLE "BoardGames" ADD COLUMN IF NOT EXISTS "CopiedFromOwner" character varying(80) NULL;

            DROP INDEX IF EXISTS "IX_BoardGames_Slug";
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_BoardGames_OwnerId_Slug" ON "BoardGames" ("OwnerId", "Slug");
            CREATE INDEX IF NOT EXISTS "IX_BoardGames_OwnerId" ON "BoardGames" ("OwnerId");
            CREATE INDEX IF NOT EXISTS "IX_BoardGames_Visibility" ON "BoardGames" ("Visibility");
            """,
            ct);

        // Migrar usuarios existentes de la tabla legacy "AdminUsers" hacia "Users" si "Users" todavía está vacía
        await MigrateLegacyAdminUsersAsync(defaultAdminSlug, defaultAdminDisplayName, ct);
    }

    private async Task MigrateLegacyAdminUsersAsync(
        string defaultAdminSlug,
        string defaultAdminDisplayName,
        CancellationToken ct)
    {
        if (await db.Users.AnyAsync(ct))
            return;

        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose)
            await conn.OpenAsync(ct);

        try
        {
            await using (var checkCmd = conn.CreateCommand())
            {
                checkCmd.CommandText = """SELECT to_regclass('"AdminUsers"') IS NOT NULL;""";
                var existsObj = await checkCmd.ExecuteScalarAsync(ct);
                if (existsObj is not true)
                    return;
            }

            var legacyRows = new List<(Guid Id, string Username, string PasswordHash, DateTime CreatedAtUtc, DateTime UpdatedAtUtc)>();
            await using (var selectCmd = conn.CreateCommand())
            {
                selectCmd.CommandText = """
                    SELECT "Id", "Username", "PasswordHash", "CreatedAtUtc", "UpdatedAtUtc"
                    FROM "AdminUsers"
                    ORDER BY "CreatedAtUtc" ASC;
                    """;

                await using var reader = await selectCmd.ExecuteReaderAsync(ct);
                while (await reader.ReadAsync(ct))
                {
                    var id = reader.GetGuid(0);
                    var username = reader.GetString(1);
                    var passwordHash = reader.GetString(2);
                    var createdAt = DateTime.SpecifyKind(reader.GetDateTime(3), DateTimeKind.Utc);
                    var updatedAt = DateTime.SpecifyKind(reader.GetDateTime(4), DateTimeKind.Utc);
                    legacyRows.Add((id, username, passwordHash, createdAt, updatedAt));
                }
            }

            if (legacyRows.Count == 0)
                return;

            var usedSlugs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < legacyRows.Count; i++)
            {
                var row = legacyRows[i];
                var baseSlug = i == 0 ? defaultAdminSlug : SlugService.NormalizeUserSlug(row.Username);
                if (!SlugService.ValidateUserSlug(baseSlug).Valid)
                    baseSlug = $"user-{i + 1}";

                var candidateSlug = baseSlug;
                var suffix = 2;
                while (!usedSlugs.Add(candidateSlug))
                    candidateSlug = $"{baseSlug}-{suffix++}";

                db.Users.Add(new AppUser
                {
                    Id = row.Id,
                    Username = row.Username.Trim().ToLowerInvariant(),
                    Email = null,
                    DisplayName = i == 0 ? defaultAdminDisplayName : row.Username,
                    CustomSlug = candidateSlug,
                    CollectionTitle = i == 0 ? "Mis Juegos de Mesa" : $"Ludoteca de {row.Username}",
                    CollectionSubtitle = null,
                    PasswordHash = row.PasswordHash,
                    Role = UserRoles.SuperAdmin,
                    CreatedAtUtc = row.CreatedAtUtc,
                    UpdatedAtUtc = row.UpdatedAtUtc
                });
            }

            await db.SaveChangesAsync(ct);
            logger.LogInformation("Se migraron {Count} usuarios legacy desde AdminUsers hacia Users.", legacyRows.Count);
        }
        finally
        {
            if (shouldClose)
                await conn.CloseAsync();
        }
    }

    private async Task SeedFreshCatalogAsync(Guid ownerId, CancellationToken ct)
    {
        var items = await LoadSeedItemsAsync(ct);
        if (items.Count == 0)
            return;

        var now = DateTime.UtcNow;
        var entities = items.Select((item, idx) => new BoardGame
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            Slug = string.IsNullOrWhiteSpace(item.Slug) ? SlugService.Slugify(item.Name) : item.Slug,
            Name = item.Name.Trim(),
            MinPlayers = Math.Max(1, item.MinPlayers),
            MaxPlayers = Math.Max(item.MinPlayers, item.MaxPlayers),
            UnlimitedPlayers = item.UnlimitedPlayers,
            Publisher = item.Publisher.Trim(),
            Moods = item.Moods?.Where(m => !string.IsNullOrWhiteSpace(m)).Select(m => m.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList() ?? [],
            MinAge = Math.Max(1, item.MinAge),
            DurationMinutes = item.DurationMinutes,
            MaxDurationMinutes = item.DurationMinutes.HasValue && item.MaxDurationMinutes.HasValue && item.MaxDurationMinutes.Value > item.DurationMinutes.Value
                ? item.MaxDurationMinutes
                : null,
            DurationEstimated = item.DurationEstimated,
            Expansions = item.Expansions ?? [],
            Description = item.Description?.Trim() ?? string.Empty,
            ImageUrl = item.ImageUrl,
            BggId = item.BggId,
            IsFavorite = false,
            PlayCount = 0,
            Visibility = GameVisibility.Public,
            CreatedAtUtc = now.AddSeconds(idx),
            UpdatedAtUtc = now.AddSeconds(idx)
        }).ToList();

        db.BoardGames.AddRange(entities);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Se sembraron {Count} juegos iniciales (públicos) desde seed-games.json.", entities.Count);
    }

    public async Task<int> ApplySeedUpgradesAsync(Guid ownerId, bool force, CancellationToken ct = default)
    {
        var existingGames = await db.BoardGames.Where(g => g.OwnerId == ownerId).ToListAsync(ct);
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

        var retiredRows = existingGames.Where(g => RetiredExpansionSlugs.Contains(g.Slug)).ToList();
        foreach (var row in retiredRows)
        {
            db.BoardGames.Remove(row);
            updatedCount++;
        }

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
                    DurationMinutes = cur.DurationMinutes ?? s.DurationMinutes,
                    MaxDurationMinutes = cur.MaxDurationMinutes ?? s.MaxDurationMinutes
                });
            }
            else if (added.Add(cur.Name))
            {
                result.Add(cur);
            }
        }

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
        public int? MaxDurationMinutes { get; set; }
        public bool DurationEstimated { get; set; }
        public List<GameExpansion>? Expansions { get; set; }
        public string? Description { get; set; }
        public string? ImageUrl { get; set; }
        public int? BggId { get; set; }
    }
}
