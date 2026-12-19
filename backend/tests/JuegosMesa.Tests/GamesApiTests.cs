using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using JuegosMesa.Api.Contracts;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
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
    public async Task Health_And_Seed_Should_Contain_All_62_Games()
    {
        var health = await _client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var games = await _client.GetFromJsonAsync<List<BoardGameDto>>("/api/games");
        Assert.NotNull(games);
        Assert.Equal(62, games.Count);
        Assert.Contains(games, g => g.Name == "Catan" && g.Publisher == "Devir");
        Assert.Contains(games, g => g.Name == "HDP" && g.Expansions.Count == 13);
        Assert.Contains(games, g => g.Name == "Say my name" && g.Expansions.SequenceEqual(["2", "3"]));
        Assert.Contains(games, g => g.Name == "Mil Kilometros" && g.MaxPlayers == 6);
    }

    [Fact]
    public async Task Public_Filters_And_Meta_Work()
    {
        var meta = await _client.GetFromJsonAsync<CatalogMetaDto>("/api/games/meta");
        Assert.NotNull(meta);
        Assert.Equal(62, meta.TotalGames);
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
    public async Task Create_Without_Auth_Returns_401()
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
            IsFavorite: false,
            PlayCount: 0);

        var res = await _client.PostAsJsonAsync("/api/games", payload);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Admin_Can_Login_Create_Update_Play_And_Delete_Game()
    {
        var loginRes = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequest("admin", "test-secret-123"));
        Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);
        var login = await loginRes.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);
        Assert.False(string.IsNullOrWhiteSpace(login.Token));

        using var authReq = new HttpRequestMessage(HttpMethod.Post, "/api/games")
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
                Expansions: [],
                Description: "Armá mosaicos de azulejos optimizando puntajes.",
                Notes: "Comprado hoy",
                ImageUrl: null,
                IsFavorite: true,
                PlayCount: 0))
        };
        authReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);

        var createRes = await _client.SendAsync(authReq);
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<BoardGameDto>();
        Assert.NotNull(created);
        Assert.Equal("azul", created.Slug);
        Assert.True(created.IsFavorite);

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
    public async Task Seed_Cover_Static_File_Is_Served()
    {
        var res = await _client.GetAsync("/uploads/covers/catan.webp");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("image/webp", res.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Admin_Can_Upload_Cover_Image_And_Serve_It()
    {
        var loginRes = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequest("admin", "test-secret-123"));
        var login = await loginRes.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);

        // Minimal valid 1x1 PNG bytes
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
        Assert.True(uploaded.TryGetValue("url", out var url));
        Assert.StartsWith("/uploads/covers/mi-nuevo-juego-", url);

        var fetchRes = await _client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, fetchRes.StatusCode);
        Assert.Equal("image/png", fetchRes.Content.Headers.ContentType?.MediaType);
    }
}
