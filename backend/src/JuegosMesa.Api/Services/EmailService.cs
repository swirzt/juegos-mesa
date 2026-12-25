using System.Net;
using System.Net.Mail;

namespace JuegosMesa.Api.Services;

public sealed class EmailService(IConfiguration configuration, ILogger<EmailService> logger)
{
    public bool IsConfigured => !string.IsNullOrWhiteSpace(configuration["Smtp:Host"]);

    public async Task<(bool Sent, string? Error)> SendInviteEmailAsync(
        string toEmail,
        string inviteCode,
        string registerUrl,
        string? invitedByName,
        CancellationToken ct)
    {
        var host = configuration["Smtp:Host"];
        if (string.IsNullOrWhiteSpace(host))
            return (false, "SMTP no está configurado en el servidor. Podés copiar el código o el link y enviarlo manualmente.");

        var port = configuration.GetValue("Smtp:Port", 587);
        var user = configuration["Smtp:User"];
        var password = configuration["Smtp:Password"];
        var from = configuration["Smtp:From"] ?? user ?? "noreply@mesa.wirzt.com.ar";
        var enableSsl = configuration.GetValue("Smtp:EnableSsl", true);

        try
        {
            using var message = new MailMessage(from, toEmail)
            {
                Subject = "Invitación a crear tu Ludoteca de Juegos de Mesa",
                Body = $"""
                    ¡Hola!

                    {(string.IsNullOrWhiteSpace(invitedByName) ? "Te invitaron" : $"{invitedByName} te invitó")} a crear tu propia colección de juegos de mesa.

                    Registrate directamente desde este link:
                    {registerUrl}

                    O ingresá este código de invitación manualmente:
                    {inviteCode}

                    El código tiene una validez de 7 días y es de un solo uso.
                    """,
                IsBodyHtml = false
            };

            using var client = new SmtpClient(host, port)
            {
                EnableSsl = enableSsl,
                DeliveryMethod = SmtpDeliveryMethod.Network
            };

            if (!string.IsNullOrWhiteSpace(user))
            {
                client.Credentials = new NetworkCredential(user, password ?? string.Empty);
            }

            await client.SendMailAsync(message, ct);
            return (true, null);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Error al enviar mail de invitación a {Email}", toEmail);
            return (false, "No se pudo enviar el correo vía SMTP. Podés copiar el link o código y pasarlo manualmente.");
        }
    }
}
