using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using JuegosMesa.Api.Contracts;
using JuegosMesa.Api.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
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
    private readonly HttpClient _client;

    public GamesApiTests(JuegosMesaFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_And_Seed_Should_Contain_60_Base_Games_And_Rich_Expansions()
    {
        var health = await _client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var games = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games");
        Assert.NotNull(games);
        Assert.Equal(60, games.Count);

        var catan = Assert.Single(games, g => g.Slug == "catan");
        Assert.Equal("Devir", catan.Publisher);
        Assert.Contains(catan.Expansions, e =>
            e.Name == "Ciudades y Caballeros"
            && e.ImageUrl == "/uploads/covers/catan-ciudades-y-caballeros.webp"
            && !string.IsNullOrWhiteSpace(e.Summary));

        var melomano = Assert.Single(games, g => g.Slug == "melomano");
        Assert.Equal(60, melomano.DurationMinutes);
        Assert.False(melomano.DurationEstimated);
        Assert.Contains(melomano.Expansions, e => e.Name.Contains("Vol. 1"));

        var hdp = Assert.Single(games, g => g.Slug == "hdp");
        Assert.Equal(13, hdp.Expansions.Count);
        Assert.All(hdp.Expansions, e => Assert.False(string.IsNullOrWhiteSpace(e.ImageUrl)));

        var sayMyName = Assert.Single(games, g => g.Slug == "say-my-name");
        Assert.Equal(2, sayMyName.Expansions.Count);

        var milKm = Assert.Single(games, g => g.Slug == "mil-kilometros");
        Assert.Equal("Mil Kilómetros", milKm.Name);
        Assert.Equal(6, milKm.MaxPlayers);
        Assert.Equal(45, milKm.DurationMinutes);
        Assert.False(milKm.DurationEstimated);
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
        Assert.Equal(60, meta.TotalGames);
        Assert.Equal(20, meta.TotalExpansions);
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
            PlayCount: 0);

        var res = await _client.PostAsJsonAsync("/api/games", payload);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);

        var bggRes = await _client.GetAsync("/api/bgg/search?q=catan");
        Assert.Equal(HttpStatusCode.Unauthorized, bggRes.StatusCode);
    }

    [Fact]
    public async Task Admin_Can_Create_Game_With_Player_Adding_Expansion_And_Filter_By_Expanded_Count()
    {
        var loginRes = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequest("admin", "test-secret-123"));
        Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);
        var login = await loginRes.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);

        var exp = new GameExpansionDto(
            Name: "Ampliación 5-6 jugadores",
            Summary: "Agrega piezas para jugar hasta 6 personas.",
            ImageUrl: null,
            AddsPlayers: true,
            NewMaxPlayers: 6,
            Difficulty: "Igual",
            MinAge: 8,
            DurationMinutes: 50);

        using var createReq = new HttpRequestMessage(HttpMethod.Post, "/api/games")
        {
            Content = JsonContent.Create(new UpsertBoardGameRequest(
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
                Notes: "Comprado hoy",
                ImageUrl: null,
                BggId: 230802,
                IsFavorite: true,
                PlayCount: 0))
        };
        createReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);

        var createRes = await _client.SendAsync(createReq);
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(created);
        Assert.Equal("azul", created.Slug);
        Assert.Equal(230802, created.BggId);
        Assert.Single(created.Expansions);
        Assert.True(created.Expansions[0].AddsPlayers);
        Assert.Equal(6, created.Expansions[0].NewMaxPlayers);

        // Filtering by 6 players should match Azul thanks to its expansion!
        var sixPlayerGames = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games?players=6&q=Azul");
        Assert.NotNull(sixPlayerGames);
        Assert.Contains(sixPlayerGames, g => g.Id == created.Id);

        using var playReq = new HttpRequestMessage(HttpMethod.Post, $"/api/games/{created.Id}/play")
        {
            Content = JsonContent.Create(new PlayDeltaRequest(1))
        };
        playReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);
        var playRes = await _client.SendAsync(playReq);
        Assert.Equal(HttpStatusCode.OK, playRes.StatusCode);
        var played = await playRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.Equal(1, played!.PlayCount);

        using var deleteReq = new HttpRequestMessage(HttpMethod.Delete, $"/api/games/{created.Id}");
        deleteReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);
        var deleteRes = await _client.SendAsync(deleteReq);
        Assert.Equal(HttpStatusCode.NoContent, deleteRes.StatusCode);
    }

    [Fact]
    public async Task Seed_Covers_And_Upload_Work()
    {
        var res = await _client.GetAsync("/uploads/covers/catan.webp");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("image/webp", res.Content.Headers.ContentType?.MediaType);

        var expCover = await _client.GetAsync("/uploads/covers/exp-hdp-futbol.webp");
        Assert.Equal(HttpStatusCode.OK, expCover.StatusCode);

        var loginRes = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequest("admin", "test-secret-123"));
        var login = await loginRes.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);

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
}
