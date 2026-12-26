using System.Text;
using JuegosMesa.Api.Data;
using JuegosMesa.Api.Domain;
using JuegosMesa.Api.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Host=localhost;Port=5432;Database=juegos_mesa;Username=juegos_mesa;Password=juegos_dev_password";

var useInMemory = builder.Configuration.GetValue("Database:UseInMemory", false);
if (useInMemory)
{
    var dbName = builder.Configuration["Database:InMemoryName"] ?? "JuegosMesaTestDb";
    builder.Services.AddDbContext<JuegosMesaDbContext>(options => options.UseInMemoryDatabase(dbName));
}
else
{
    builder.Services.AddDbContext<JuegosMesaDbContext>(options => options.UseNpgsql(connectionString));
}

builder.Services.AddSingleton<CoverStorageService>();
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<EmailService>();
builder.Services.AddSingleton<IPasswordHasher<AppUser>, PasswordHasher<AppUser>>();
builder.Services.AddScoped<DatabaseInitializer>();

builder.Services.AddHttpClient<BggLookupService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(12);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("JuegosMesaApp/1.0 (+https://github.com/swirzt/juegos-mesa)");
});

builder.Services.AddHttpClient("CoverDownloader", client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("JuegosMesaApp/1.0 (+https://github.com/swirzt/juegos-mesa)");
});

var jwtKey = builder.Configuration["Jwt:Key"] ?? "DEV_ONLY_CHANGE_IN_PRODUCTION_MIN_32_CHARS_KEY!";
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "juegos-mesa-api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "juegos-mesa-web";

builder.Services
    .AddAuthentication(options =>
    {
        options.DefaultAuthenticateScheme = "SmartAuth";
        options.DefaultChallengeScheme = "SmartAuth";
    })
    .AddPolicyScheme("SmartAuth", "JWT or Personal API Token", options =>
    {
        options.ForwardDefaultSelector = context =>
            ApiTokenAuthenticationHandler.ExtractApiToken(context.Request) is not null
                ? ApiTokenAuthenticationHandler.SchemeName
                : JwtBearerDefaults.AuthenticationScheme;
    })
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };
    })
    .AddScheme<AuthenticationSchemeOptions, ApiTokenAuthenticationHandler>(
        ApiTokenAuthenticationHandler.SchemeName,
        _ => { });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy("WebSessionOnly", policy =>
        policy.RequireAuthenticatedUser().RequireClaim("auth_method", "jwt"));

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        var origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
            ?? ["http://localhost:5173", "http://localhost:4173"];
        policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
    });
});

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var initializer = scope.ServiceProvider.GetRequiredService<DatabaseInitializer>();
    try
    {
        await initializer.InitializeAsync();
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Error crítico al inicializar o migrar la base de datos al arrancar.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

var storage = app.Services.GetRequiredService<CoverStorageService>();
Directory.CreateDirectory(storage.UploadsRoot);
var contentTypeProvider = new FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".webp"] = "image/webp";
contentTypeProvider.Mappings[".avif"] = "image/avif";

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(storage.UploadsRoot),
    RequestPath = "/uploads",
    ContentTypeProvider = contentTypeProvider,
    OnPrepareResponse = ctx =>
    {
        ctx.Context.Response.Headers.CacheControl = "public, max-age=604800";
    }
});

app.UseCors("Frontend");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program;
