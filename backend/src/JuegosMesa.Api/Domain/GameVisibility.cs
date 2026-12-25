namespace JuegosMesa.Api.Domain;

public enum GameVisibility
{
    /// <summary>Solo visible para el dueño; oculto en la web personalizada y en la comunidad.</summary>
    Private = 0,

    /// <summary>Visible en la web personalizada del usuario; no disponible para copiar por otros.</summary>
    Normal = 1,

    /// <summary>Visible en la web personalizada y disponible para que otros usuarios lo importen/copien.</summary>
    Public = 2
}

public static class GameVisibilityExtensions
{
    public static string ToApiString(this GameVisibility visibility) => visibility switch
    {
        GameVisibility.Private => "private",
        GameVisibility.Public => "public",
        _ => "normal"
    };

    public static bool TryParseApiString(string? raw, out GameVisibility visibility)
    {
        switch (raw?.Trim().ToLowerInvariant())
        {
            case "private":
            case "privado":
                visibility = GameVisibility.Private;
                return true;
            case "normal":
                visibility = GameVisibility.Normal;
                return true;
            case "public":
            case "publico":
            case "público":
                visibility = GameVisibility.Public;
                return true;
            default:
                visibility = GameVisibility.Normal;
                return false;
        }
    }
}
