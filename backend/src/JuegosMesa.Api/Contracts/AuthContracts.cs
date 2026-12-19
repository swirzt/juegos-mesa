using System.ComponentModel.DataAnnotations;

namespace JuegosMesa.Api.Contracts;

public sealed record LoginRequest(
    [Required, StringLength(80)] string Username,
    [Required, StringLength(200)] string Password);

public sealed record LoginResponse(
    string Token,
    string Username,
    DateTime ExpiresAtUtc);

public sealed record ChangePasswordRequest(
    [Required, StringLength(200)] string CurrentPassword,
    [Required, StringLength(200, MinimumLength = 6)] string NewPassword);
