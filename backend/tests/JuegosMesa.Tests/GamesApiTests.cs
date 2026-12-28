using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace JuegosMesa.Tests;

public sealed class JuegosMesaFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly string _dbName = $"JuegosMesaTest_{Guid.NewGuid():N}";
    private readonly string _uploadsDir = Path.Combine(Path.GetTempPath(), $"juegos-mesa-tests-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Database:UseInMemory", "true");
        builder.UseSetting("Database:InMemoryName", _dbName);
        builder.UseSetting("Database:AutoEnsureCreated", "true");
        builder.UseSetting("Database:AutoSeedGames", "true");
        builder.UseSetting("Storage:UploadsPath", _uploadsDir);
        builder.UseSetting("Admin:Username", "admin");
        builder.UseSetting("Admin:Password", "test-secret-123");
        builder.UseSetting("Admin:Slug", "santi");
        builder.UseSetting("Admin:DisplayName", "Santi");
        builder.UseSetting("Jwt:Key", "TEST_ONLY_SUPER_SECRET_KEY_AT_LEAST_32_CHARS_LONG!");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (Directory.Exists(_uploadsDir))
        {
            try { Directory.Delete(_uploadsDir, true); } catch { }
        }
    }
}

public sealed class GamesApiTests : IClassFixture<JuegosMesaFactory>
{
    private readonly JuegosMesaFactory _factory;
    private readonly HttpClient _client;

    public GamesApiTests(JuegosMesaFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_And_Seed_Should_Contain_60_Public_Games_Under_Santi_Slug()
    {
        var health = await _client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var directory = await _client.GetFromJsonAsync<List<DirectoryUserDto>>("/api/catalog/directory");
        Assert.NotNull(directory);
        var santi = Assert.Single(directory, u => u.CustomSlug == "santi");
        Assert.Equal("Santi", santi.DisplayName);
        Assert.True(santi.VisibleGamesCount >= 60);
        Assert.True(santi.PublicGamesCount >= 60);

        var catalog = await _client.GetFromJsonAsync<UserCatalogResponse>("/api/catalog/santi");
        Assert.NotNull(catalog);
        Assert.False(catalog.IsOwner);
        Assert.Equal("santi", catalog.Owner.CustomSlug);
        Assert.True(catalog.Games.Count >= 60);
        Assert.All(catalog.Games, g =>
        {
            Assert.Equal("public", g.Visibility);
            Assert.Null(g.Notes);
        });

        var catan = Assert.Single(catalog.Games, g => g.Slug == "catan");
        Assert.Equal("Devir", catan.Publisher);
        Assert.Contains(catan.Expansions, e =>
            e.Name == "Ciudades y Caballeros"
            && e.ImageUrl == "/uploads/covers/catan-ciudades-y-caballeros.webp"
            && !string.IsNullOrWhiteSpace(e.Summary));
    }

    [Fact]
    public void Legacy_String_Array_Expansions_Deserialize_Backward_Compatibly()
    {
        var legacy = JuegosMesaDbContext.DeserializeExpansions("""["2","3","Fútbol"]""");
        Assert.Equal(3, legacy.Count);
        Assert.Equal("Fútbol", legacy[2].Name);
        Assert.Null(legacy[2].Summary);
    }

    [Fact]
    public async Task Public_Filters_And_Meta_Work()
    {
        var meta = await _client.GetFromJsonAsync<CatalogMetaDto>("/api/games/meta");
        Assert.NotNull(meta);
        Assert.True(meta.TotalGames >= 60);
        Assert.True(meta.TotalExpansions >= 20);
        Assert.True(meta.Moods.Count >= 8);
        Assert.True(meta.Publishers.Count >= 10);

        var forTenPlayers = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?players=10&mood=Party");
        Assert.NotNull(forTenPlayers);
        Assert.NotEmpty(forTenPlayers);
        Assert.All(forTenPlayers, g =>
        {
            Assert.True(g.MinPlayers <= 10);
            Assert.True(g.UnlimitedPlayers || g.MaxPlayers >= 10);
            Assert.Contains(g.Moods, m => m.Equals("Party", StringComparison.OrdinalIgnoreCase));
        });
    }

    [Fact]
    public async Task Protected_Endpoints_Without_Auth_Return_401()
    {
        var payload = new UpsertBoardGameRequest(
            Name: "Azul",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Next Move",
            Moods: ["Estrategia"],
            MinAge: 8,
            DurationMinutes: 40,
            Expansions: [],
            Description: "Azulejos portugueses",
            Notes: null,
            ImageUrl: null,
            BggId: 230802,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal");

        var res = await _client.PostAsJsonAsync("/api/games", payload);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);

        var bggRes = await _client.GetAsync("/api/bgg/search?q=catan");
        Assert.Equal(HttpStatusCode.Unauthorized, bggRes.StatusCode);
    }

    [Fact]
    public async Task Admin_Can_Create_Game_With_Player_Adding_Expansion_And_Filter_By_Expanded_Count()
    {
        var login = await LoginAsync("admin", "test-secret-123");
        Assert.Equal("santi", login.User.CustomSlug);
        Assert.Equal(UserRoles.SuperAdmin, login.User.Role);

        var exp = new GameExpansionDto(
            Name: "Ampliación 5-6 jugadores",
            Summary: "Agrega piezas para jugar hasta 6 personas.",
            ImageUrl: null,
            AddsPlayers: true,
            NewMaxPlayers: 6,
            Difficulty: "Igual",
            MinAge: 8,
            DurationMinutes: 50);

        using var createReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "Azul",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia", "Familiar"],
            MinAge: 8,
            DurationMinutes: 40,
            Expansions: [exp],
            Description: "Armá mosaicos de azulejos optimizando puntajes.",
            Notes: "Comprado hoy - nota secreta",
            ImageUrl: null,
            BggId: 230802,
            IsFavorite: true,
            PlayCount: 0,
            Visibility: "normal"));

        var createRes = await _client.SendAsync(createReq);
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(created);
        Assert.Equal("azul", created.Slug);
        Assert.Equal("Comprado hoy - nota secreta", created.Notes);
        Assert.Equal("normal", created.Visibility);

        // Anonymous visitor sees the game on /santi but NEVER sees Notes
        var anonCatalog = await _client.GetFromJsonAsync<UserCatalogResponse>("/api/catalog/santi");
        var anonAzul = Assert.Single(anonCatalog!.Games, g => g.Id == created.Id);
        Assert.Null(anonAzul.Notes);

        // Filtering by 6 players should match Azul thanks to its expansion
        var sixPlayerGames = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?players=6&q=Azul");
        Assert.NotNull(sixPlayerGames);
        Assert.Contains(sixPlayerGames, g => g.Id == created.Id);

        using var playReq = AuthedRequest(HttpMethod.Post, $"/api/games/{created.Id}/play", login.Token, new PlayDeltaRequest(1));
        var playRes = await _client.SendAsync(playReq);
        Assert.Equal(HttpStatusCode.OK, playRes.StatusCode);
        var played = await playRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.Equal(1, played!.PlayCount);

        using var deleteReq = AuthedRequest(HttpMethod.Delete, $"/api/games/{created.Id}", login.Token);
        var deleteRes = await _client.SendAsync(deleteReq);
        Assert.Equal(HttpStatusCode.NoContent, deleteRes.StatusCode);
    }

    [Fact]
    public async Task Invite_Registration_Visibility_Community_Copy_And_Api_Token_Workflow()
    {
        var admin = await LoginAsync("admin", "test-secret-123");

        // 1. SuperAdmin creates an invite token (XXXX-XXXX, 7-day expiry)
        using var invReq = AuthedRequest(HttpMethod.Post, "/api/admin/invites", admin.Token,
            new CreateInviteRequest("mati@example.com", "Para Mati", SendEmail: false));
        var invRes = await _client.SendAsync(invReq);
        Assert.Equal(HttpStatusCode.Created, invRes.StatusCode);
        var createdInv = await invRes.Content.ReadFromJsonAsync<CreateInviteResponse>();
        Assert.NotNull(createdInv);
        Assert.Matches(new Regex("^[A-Z]{4}-[A-Z]{4}$"), createdInv.Invite.Code);
        Assert.InRange((createdInv.Invite.ExpiresAtUtc - createdInv.Invite.CreatedAtUtc).TotalDays, 6.9, 7.1);

        // 2. Preview invite works
        var preview = await _client.GetFromJsonAsync<InvitePreviewDto>($"/api/auth/invite/{createdInv.Invite.Code}");
        Assert.NotNull(preview);
        Assert.True(preview.Valid);
        Assert.Equal("mati@example.com", preview.RecipientEmail);

        // 3. Register new user using invite code
        var regRes = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            InviteCode: createdInv.Invite.Code,
            Username: "mati",
            Email: "mati@example.com",
            DisplayName: "Mati",
            CustomSlug: "mati_juegos",
            Password: "mati-password-123",
            ThemePalette: "emerald"));
        Assert.Equal(HttpStatusCode.Created, regRes.StatusCode);
        var mati = await regRes.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(mati);
        Assert.Equal("mati_juegos", mati.User.CustomSlug);
        Assert.Equal("emerald", mati.User.ThemePalette);
        Assert.Equal(UserRoles.User, mati.User.Role);

        // 3b. Mati updates his page color palette to "sunset"
        using var paletteReq = AuthedRequest(HttpMethod.Put, "/api/auth/profile", mati.Token, new UpdateProfileRequest(
            DisplayName: "Mati",
            CustomSlug: "mati_juegos",
            Email: "mati@example.com",
            CollectionTitle: "Ludoteca de Mati",
            CollectionSubtitle: null,
            ThemePalette: "sunset"));
        var paletteRes = await _client.SendAsync(paletteReq);
        Assert.Equal(HttpStatusCode.OK, paletteRes.StatusCode);
        var updatedProfile = await paletteRes.Content.ReadFromJsonAsync<UserProfileDto>();
        Assert.Equal("sunset", updatedProfile!.ThemePalette);

        // 4. Reusing the same invite code fails
        var reuseRes = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            InviteCode: createdInv.Invite.Code,
            Username: "otro",
            Email: "otro@example.com",
            DisplayName: "Otro",
            CustomSlug: "otro",
            Password: "password-123"));
        Assert.Equal(HttpStatusCode.BadRequest, reuseRes.StatusCode);

        // 5. Expired invite fails
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<JuegosMesaDbContext>();
            db.InviteTokens.Add(new InviteToken
            {
                Id = Guid.NewGuid(),
                Code = "VENC-IDOX",
                CreatedByUserId = admin.User.Id,
                CreatedAtUtc = DateTime.UtcNow.AddDays(-8),
                ExpiresAtUtc = DateTime.UtcNow.AddDays(-1)
            });
            await db.SaveChangesAsync();
        }
        var expiredRes = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            InviteCode: "VENC-IDOX",
            Username: "tarde",
            Email: null,
            DisplayName: "Tarde",
            CustomSlug: "tarde",
            Password: "password-123"));
        Assert.Equal(HttpStatusCode.BadRequest, expiredRes.StatusCode);

        // 6. Regular user CANNOT create invites
        using var forbiddenInv = AuthedRequest(HttpMethod.Post, "/api/admin/invites", mati.Token,
            new CreateInviteRequest(null, "Intento", false));
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.SendAsync(forbiddenInv)).StatusCode);

        // 7. Mati creates 3 games: Private, Normal, Public (with secret notes)
        var privateGame = await CreateGameForAsync(mati.Token, "Juego Secreto", "private", "Nota muy privada");
        var normalGame = await CreateGameForAsync(mati.Token, "Juego Normal", "normal", "Nota normal privada");
        var publicGame = await CreateGameForAsync(mati.Token, "Juego Compartido", "public", "Nota compartida privada");

        // 8. Anonymous viewing /mati_juegos sees ONLY Normal + Public, NEVER Private, NEVER Notes
        var anonMati = await _client.GetFromJsonAsync<UserCatalogResponse>("/api/catalog/mati_juegos");
        Assert.NotNull(anonMati);
        Assert.False(anonMati.IsOwner);
        Assert.Equal(2, anonMati.Games.Count);
        Assert.DoesNotContain(anonMati.Games, g => g.Id == privateGame.Id);
        Assert.All(anonMati.Games, g => Assert.Null(g.Notes));

        // 9. Owner viewing /mati_juegos sees ALL 3 including Private and Notes
        using var ownerViewReq = AuthedRequest(HttpMethod.Get, "/api/catalog/mati_juegos", mati.Token);
        var ownerView = await (await _client.SendAsync(ownerViewReq)).Content.ReadFromJsonAsync<UserCatalogResponse>();
        Assert.NotNull(ownerView);
        Assert.True(ownerView.IsOwner);
        Assert.Equal(3, ownerView.Games.Count);
        Assert.Equal("Nota muy privada", ownerView.Games.Single(g => g.Id == privateGame.Id).Notes);

        // 10. Community listing for Santi shows Mati's Public game (not Normal, not Private, no Notes)
        using var commReq = AuthedRequest(HttpMethod.Get, "/api/catalog/community?q=Juego", admin.Token);
        var community = await (await _client.SendAsync(commReq)).Content.ReadFromJsonAsync<List<CommunityGameDto>>();
        Assert.NotNull(community);
        var sharedHit = Assert.Single(community, c => c.Game.Id == publicGame.Id);
        Assert.Equal("Mati", sharedHit.OwnerDisplayName);
        Assert.Null(sharedHit.Game.Notes);
        Assert.DoesNotContain(community, c => c.Game.Id == normalGame.Id || c.Game.Id == privateGame.Id);

        // 11. Santi imports Mati's Public game and modifies his copy -> Mati's original stays untouched
        using var importReq = AuthedRequest(HttpMethod.Post, $"/api/games/import/{publicGame.Id}", admin.Token);
        var importRes = await _client.SendAsync(importReq);
        Assert.Equal(HttpStatusCode.Created, importRes.StatusCode);
        var santiCopy = await importRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(santiCopy);
        Assert.NotEqual(publicGame.Id, santiCopy.Id);
        Assert.Equal(publicGame.Id, santiCopy.CopiedFromGameId);
        Assert.Null(santiCopy.Notes);

        using var editCopyReq = AuthedRequest(HttpMethod.Put, $"/api/games/{santiCopy.Id}", admin.Token, new UpsertBoardGameRequest(
            Name: "Juego Compartido (Mi Edición)",
            MinPlayers: 2,
            MaxPlayers: 5,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Familiar"],
            MinAge: 8,
            DurationMinutes: 30,
            Expansions: [],
            Description: "Editado por Santi",
            Notes: "Mi nota",
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal"));
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(editCopyReq)).StatusCode);

        // Mati's original game name is untouched
        using var matiCheckReq = AuthedRequest(HttpMethod.Get, $"/api/games/{publicGame.Id}", mati.Token);
        var matiOriginal = await (await _client.SendAsync(matiCheckReq)).Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.Equal("Juego Compartido", matiOriginal!.Name);

        // Santi CANNOT edit or delete Mati's original game
        using var hijackDelete = AuthedRequest(HttpMethod.Delete, $"/api/games/{publicGame.Id}", admin.Token);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.SendAsync(hijackDelete)).StatusCode);

        // Clean up Santi's imported copy to keep shared fixture clean for other tests
        using var cleanupCopy = AuthedRequest(HttpMethod.Delete, $"/api/games/{santiCopy.Id}", admin.Token);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(cleanupCopy)).StatusCode);

        // 12. Developer API Token: Mati creates a PAT, uses it to bulk-load games, cannot manage tokens with PAT, and revokes it
        using var patCreateReq = AuthedRequest(HttpMethod.Post, "/api/developer/tokens", mati.Token, new CreateApiTokenRequest("Agente IA"));
        var patCreateRes = await _client.SendAsync(patCreateReq);
        Assert.Equal(HttpStatusCode.Created, patCreateRes.StatusCode);
        var patData = await patCreateRes.Content.ReadFromJsonAsync<CreateApiTokenResponse>();
        Assert.NotNull(patData);
        Assert.StartsWith("jm_pat_", patData.PlainTextToken);

        // Bulk create via /api/v1/games/bulk using API token
        using var bulkReq = AuthedRequest(HttpMethod.Post, "/api/v1/games/bulk", patData.PlainTextToken,
            new BulkCreateGamesRequest(
                Games:
                [
                    new BulkGameItemRequest(Name: "Dixit", Publisher: "Libellud", MinPlayers: 3, MaxPlayers: 8, DurationMinutes: 30, Moods: ["Party", "Familiar"], Visibility: "public"),
                    new BulkGameItemRequest(Name: "Carcassonne", Publisher: "Devir", MinPlayers: 2, MaxPlayers: 5, DurationMinutes: 35),
                    new BulkGameItemRequest(Name: "Dixit", Publisher: "Libellud") // duplicate in same batch -> skipped
                ],
                SkipDuplicates: true,
                DownloadExternalCovers: false));
        var bulkRes = await _client.SendAsync(bulkReq);
        Assert.Equal(HttpStatusCode.OK, bulkRes.StatusCode);
        var bulkBody = await bulkRes.Content.ReadFromJsonAsync<BulkCreateGamesResponse>();
        Assert.NotNull(bulkBody);
        Assert.Equal(2, bulkBody.CreatedCount);
        Assert.Equal(1, bulkBody.SkippedCount);
        Assert.Equal(0, bulkBody.ErrorCount);

        // PAT cannot access WebSessionOnly endpoints (e.g. /api/developer/tokens)
        using var patForbiddenReq = AuthedRequest(HttpMethod.Get, "/api/developer/tokens", patData.PlainTextToken);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.SendAsync(patForbiddenReq)).StatusCode);

        // Revoke PAT -> subsequent calls return 401
        using var revokePatReq = AuthedRequest(HttpMethod.Delete, $"/api/developer/tokens/{patData.Token.Id}", mati.Token);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(revokePatReq)).StatusCode);

        using var afterRevokeReq = AuthedRequest(HttpMethod.Post, "/api/v1/games/bulk", patData.PlainTextToken,
            new BulkCreateGamesRequest([new BulkGameItemRequest("Otro")]));
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.SendAsync(afterRevokeReq)).StatusCode);
    }

    [Fact]
    public async Task Duration_Ranges_And_Fixed_Values_Validate_Persist_Filter_And_Sort()
    {
        var login = await LoginAsync("admin", "test-secret-123");

        // 1. Invalid range: max < min -> 400
        using var badRangeReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "Rango Inválido",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia"],
            MinAge: 10,
            DurationMinutes: 60,
            Expansions: [],
            Description: "No debe guardarse",
            Notes: null,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal",
            MaxDurationMinutes: 30));
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.SendAsync(badRangeReq)).StatusCode);

        // 2. Invalid range: max without min -> 400
        using var maxOnlyReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "Solo Max",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia"],
            MinAge: 10,
            DurationMinutes: null,
            Expansions: [],
            Description: "No debe guardarse",
            Notes: null,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal",
            MaxDurationMinutes: 60));
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.SendAsync(maxOnlyReq)).StatusCode);

        // 3. Create range game (35-75 min), fixed game (45 min, normalized from 45-45), and long range game (90-150 min)
        using var rangeReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "ZZ-Rango-Medio",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia"],
            MinAge: 10,
            DurationMinutes: 35,
            Expansions: [],
            Description: "Juego con rango 35-75",
            Notes: null,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal",
            MaxDurationMinutes: 75));
        var rangeRes = await _client.SendAsync(rangeReq);
        Assert.Equal(HttpStatusCode.Created, rangeRes.StatusCode);
        var rangeGame = await rangeRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(rangeGame);
        Assert.Equal(35, rangeGame.DurationMinutes);
        Assert.Equal(75, rangeGame.MaxDurationMinutes);

        using var fixedNormReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "ZZ-Fijo-45",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia"],
            MinAge: 10,
            DurationMinutes: 45,
            Expansions: [],
            Description: "Juego con duración fija 45",
            Notes: null,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal",
            MaxDurationMinutes: 45));
        var fixedNormRes = await _client.SendAsync(fixedNormReq);
        Assert.Equal(HttpStatusCode.Created, fixedNormRes.StatusCode);
        var fixedGame = await fixedNormRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(fixedGame);
        Assert.Equal(45, fixedGame.DurationMinutes);
        Assert.Null(fixedGame.MaxDurationMinutes);

        using var longRangeReq = AuthedRequest(HttpMethod.Post, "/api/games", login.Token, new UpsertBoardGameRequest(
            Name: "ZZ-Rango-Largo",
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Devir",
            Moods: ["Estrategia"],
            MinAge: 10,
            DurationMinutes: 90,
            Expansions: [],
            Description: "Juego largo 90-150",
            Notes: null,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: "normal",
            MaxDurationMinutes: 150));
        var longRangeRes = await _client.SendAsync(longRangeReq);
        Assert.Equal(HttpStatusCode.Created, longRangeRes.StatusCode);
        var longGame = await longRangeRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(longGame);

        try
        {
            // Filter: exact 45 min (min=45&max=45) -> matches ZZ-Fijo-45 (45) and ZZ-Rango-Medio (35-75), excludes ZZ-Rango-Largo (90-150)
            var at45 = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?q=ZZ-&minDuration=45&maxDuration=45");
            Assert.NotNull(at45);
            Assert.Equal(2, at45.Count);
            Assert.Contains(at45, g => g.Id == fixedGame.Id);
            Assert.Contains(at45, g => g.Id == rangeGame.Id);

            // Filter: minDuration=70 -> matches ZZ-Rango-Medio (max 75) and ZZ-Rango-Largo (90-150), excludes ZZ-Fijo-45 (45)
            var from70 = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?q=ZZ-&minDuration=70");
            Assert.NotNull(from70);
            Assert.Equal(2, from70.Count);
            Assert.Contains(from70, g => g.Id == rangeGame.Id);
            Assert.Contains(from70, g => g.Id == longGame.Id);

            // Filter: maxDuration=40 -> matches only ZZ-Rango-Medio (min 35)
            var upTo40 = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?q=ZZ-&maxDuration=40");
            Assert.NotNull(upTo40);
            Assert.Single(upTo40, g => g.Id == rangeGame.Id);

            // Sort duration-desc: ZZ-Rango-Largo (150), ZZ-Rango-Medio (75), ZZ-Fijo-45 (45)
            var sortedDesc = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?q=ZZ-&sort=duration-desc");
            Assert.NotNull(sortedDesc);
            Assert.Equal([longGame.Id, rangeGame.Id, fixedGame.Id], sortedDesc.Select(g => g.Id).ToList());

            // Update rangeGame back to fixed 50 min
            using var updateReq = AuthedRequest(HttpMethod.Put, $"/api/games/{rangeGame.Id}", login.Token, new UpsertBoardGameRequest(
                Name: "ZZ-Rango-Medio",
                MinPlayers: 2,
                MaxPlayers: 4,
                UnlimitedPlayers: false,
                Publisher: "Devir",
                Moods: ["Estrategia"],
                MinAge: 10,
                DurationMinutes: 50,
                Expansions: [],
                Description: "Ahora fijo 50",
                Notes: null,
                ImageUrl: null,
                BggId: null,
                IsFavorite: false,
                PlayCount: 0,
                Visibility: "normal",
                MaxDurationMinutes: null));
            var updateRes = await _client.SendAsync(updateReq);
            Assert.Equal(HttpStatusCode.OK, updateRes.StatusCode);
            var updated = await updateRes.Content.ReadFromJsonAsync<BoardGameDto>();
            Assert.Equal(50, updated!.DurationMinutes);
            Assert.Null(updated.MaxDurationMinutes);
        }
        finally
        {
            foreach (var id in new[] { rangeGame.Id, fixedGame.Id, longGame.Id })
            {
                using var del = AuthedRequest(HttpMethod.Delete, $"/api/games/{id}", login.Token);
                await _client.SendAsync(del);
            }
        }
    }

    [Fact]
    public async Task Seed_Covers_And_Upload_Work()
    {
        var res = await _client.GetAsync("/uploads/covers/catan.webp");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("image/webp", res.Content.Headers.ContentType?.MediaType);

        var expCover = await _client.GetAsync("/uploads/covers/exp-hdp-futbol.webp");
        Assert.Equal(HttpStatusCode.OK, expCover.StatusCode);

        var login = await LoginAsync("admin", "test-secret-123");

        byte[] pngBytes =
        [
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
            0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
            0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
            0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
            0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
            0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
            0x42, 0x60, 0x82
        ];

        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(pngBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(fileContent, "file", "mi-juego.png");
        form.Add(new StringContent("Mi Nuevo Juego"), "nameHint");

        using var uploadReq = new HttpRequestMessage(HttpMethod.Post, "/api/uploads/cover") { Content = form };
        uploadReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);

        var uploadRes = await _client.SendAsync(uploadReq);
        Assert.Equal(HttpStatusCode.OK, uploadRes.StatusCode);
        var uploaded = await uploadRes.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        Assert.NotNull(uploaded);
        Assert.StartsWith("/uploads/covers/mi-nuevo-juego-", uploaded["url"]);

        var fetchRes = await _client.GetAsync(uploaded["url"]);
        Assert.Equal(HttpStatusCode.OK, fetchRes.StatusCode);
    }

    private async Task<LoginResponse> LoginAsync(string username, string password)
    {
        var res = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(body);
        return body;
    }

    private async Task<BoardGameDto> CreateGameForAsync(string token, string name, string visibility, string notes)
    {
        using var req = AuthedRequest(HttpMethod.Post, "/api/games", token, new UpsertBoardGameRequest(
            Name: name,
            MinPlayers: 2,
            MaxPlayers: 4,
            UnlimitedPlayers: false,
            Publisher: "Maldón",
            Moods: ["Casual"],
            MinAge: 8,
            DurationMinutes: 25,
            Expansions: [],
            Description: $"Descripción de {name}",
            Notes: notes,
            ImageUrl: null,
            BggId: null,
            IsFavorite: false,
            PlayCount: 0,
            Visibility: visibility));
        var res = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var dto = await res.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(dto);
        return dto;
    }

    private static HttpRequestMessage AuthedRequest(HttpMethod method, string url, string bearerToken, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearerToken);
        if (body is not null)
            req.Content = JsonContent.Create(body);
        return req;
    }
}
