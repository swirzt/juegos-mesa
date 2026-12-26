using System.Text.Json;
using JuegosMesa.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace JuegosMesa.Api.Data;

public sealed class JuegosMesaDbContext(DbContextOptions<JuegosMesaDbContext> options) : DbContext(options)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public DbSet<BoardGame> BoardGames => Set<BoardGame>();
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<InviteToken> InviteTokens => Set<InviteToken>();
    public DbSet<ApiToken> ApiTokens => Set<ApiToken>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var stringListConverter = new ValueConverter<List<string>, string>(
            v => JsonSerializer.Serialize(v, JsonOptions),
            v => string.IsNullOrWhiteSpace(v)
                ? new List<string>()
                : JsonSerializer.Deserialize<List<string>>(v, JsonOptions) ?? new List<string>());

        var stringListComparer = new ValueComparer<List<string>>(
            (c1, c2) => c1 != null && c2 != null && c1.SequenceEqual(c2),
            c => c.Aggregate(0, (a, v) => HashCode.Combine(a, v.GetHashCode())),
            c => c.ToList());

        var expansionsConverter = new ValueConverter<List<GameExpansion>, string>(
            v => JsonSerializer.Serialize(v, JsonOptions),
            v => DeserializeExpansions(v));

        var expansionsComparer = new ValueComparer<List<GameExpansion>>(
            (c1, c2) => JsonSerializer.Serialize(c1, JsonOptions) == JsonSerializer.Serialize(c2, JsonOptions),
            c => JsonSerializer.Serialize(c, JsonOptions).GetHashCode(),
            c => DeserializeExpansions(JsonSerializer.Serialize(c, JsonOptions)));

        modelBuilder.Entity<AppUser>(entity =>
        {
            entity.ToTable("Users");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.Username).IsUnique();
            entity.HasIndex(x => x.CustomSlug).IsUnique();
            entity.HasIndex(x => x.Email).IsUnique();

            entity.Property(x => x.Username).HasMaxLength(80).IsRequired();
            entity.Property(x => x.Email).HasMaxLength(160);
            entity.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
            entity.Property(x => x.CustomSlug).HasMaxLength(60).IsRequired();
            entity.Property(x => x.CollectionTitle).HasMaxLength(120);
            entity.Property(x => x.CollectionSubtitle).HasMaxLength(260);
            entity.Property(x => x.ThemePalette).HasMaxLength(32).IsRequired();
            entity.Property(x => x.PasswordHash).HasMaxLength(500).IsRequired();
            entity.Property(x => x.Role).HasMaxLength(32).IsRequired();
        });

        modelBuilder.Entity<BoardGame>(entity =>
        {
            entity.ToTable("BoardGames");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.OwnerId, x.Slug }).IsUnique();
            entity.HasIndex(x => x.OwnerId);
            entity.HasIndex(x => x.Visibility);
            entity.HasIndex(x => x.Name);
            entity.HasIndex(x => x.Publisher);

            entity.Property(x => x.Slug).HasMaxLength(160).IsRequired();
            entity.Property(x => x.Name).HasMaxLength(160).IsRequired();
            entity.Property(x => x.Publisher).HasMaxLength(120).IsRequired();
            entity.Property(x => x.Description).HasMaxLength(600).IsRequired();
            entity.Property(x => x.Notes).HasMaxLength(1000);
            entity.Property(x => x.ImageUrl).HasMaxLength(500);
            entity.Property(x => x.Visibility).HasConversion<int>();
            entity.Property(x => x.CopiedFromOwner).HasMaxLength(80);

            entity.HasOne(x => x.Owner)
                .WithMany()
                .HasForeignKey(x => x.OwnerId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.Property(x => x.Moods)
                .HasColumnName("MoodsJson")
                .HasConversion(stringListConverter)
                .Metadata.SetValueComparer(stringListComparer);

            entity.Property(x => x.Expansions)
                .HasColumnName("ExpansionsJson")
                .HasConversion(expansionsConverter)
                .Metadata.SetValueComparer(expansionsComparer);
        });

        modelBuilder.Entity<InviteToken>(entity =>
        {
            entity.ToTable("InviteTokens");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.Code).IsUnique();
            entity.Property(x => x.Code).HasMaxLength(16).IsRequired();
            entity.Property(x => x.RecipientEmail).HasMaxLength(160);
            entity.Property(x => x.Note).HasMaxLength(200);
        });

        modelBuilder.Entity<ApiToken>(entity =>
        {
            entity.ToTable("ApiTokens");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.TokenHash).IsUnique();
            entity.HasIndex(x => x.UserId);
            entity.Property(x => x.Name).HasMaxLength(80).IsRequired();
            entity.Property(x => x.TokenPrefix).HasMaxLength(24).IsRequired();
            entity.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
        });
    }

    public static List<GameExpansion> DeserializeExpansions(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return [];

        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind != JsonValueKind.Array)
                return [];

            var list = new List<GameExpansion>();
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (el.ValueKind == JsonValueKind.String)
                {
                    var name = el.GetString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(name))
                        list.Add(new GameExpansion { Name = name });
                }
                else if (el.ValueKind == JsonValueKind.Object)
                {
                    var item = JsonSerializer.Deserialize<GameExpansion>(el.GetRawText(), JsonOptions);
                    if (item is not null && !string.IsNullOrWhiteSpace(item.Name))
                    {
                        item.Name = item.Name.Trim();
                        list.Add(item);
                    }
                }
            }
            return list;
        }
        catch
        {
            return [];
        }
    }
}
