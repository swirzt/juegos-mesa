namespace JuegosMesa.Api.Domain;

public sealed class InviteToken
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? RecipientEmail { get; set; }
    public string? Note { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? UsedAtUtc { get; set; }
    public Guid? UsedByUserId { get; set; }
    public DateTime? RevokedAtUtc { get; set; }

    public string GetStatus(DateTime utcNow)
    {
        if (RevokedAtUtc.HasValue) return "revoked";
        if (UsedAtUtc.HasValue) return "used";
        if (ExpiresAtUtc <= utcNow) return "expired";
        return "active";
    }

    public bool IsUsable(DateTime utcNow) =>
        !RevokedAtUtc.HasValue && !UsedAtUtc.HasValue && ExpiresAtUtc > utcNow;
}
