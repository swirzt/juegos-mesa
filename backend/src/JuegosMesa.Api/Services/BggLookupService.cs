using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using JuegosMesa.Api.Contracts;

namespace JuegosMesa.Api.Services;

public sealed partial class BggLookupService(
    HttpClient http,
    IConfiguration configuration,
    ILogger<BggLookupService> logger)
{
    [GeneratedRegex(@"boardgamegeek\.com/boardgame(?:expansion)?/(\d+)", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex BggUrlIdRegex();

    [GeneratedRegex(@"^\d{1,8}$", RegexOptions.Compiled)]
    private static partial Regex PureIdRegex();

    private static readonly string[] PreferredPublishers =
        ["buró", "buro", "devir", "maldón", "maldon", "bontus", "the op", "mattel", "toyco", "ruibal"];

    public async Task<List<BggSearchHitDto>> SearchAsync(string query, CancellationToken ct)
    {
        var trimmed = query.Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
            return [];

        // 1. Direct BGG URL or numeric ID
        var directId = TryExtractBggId(trimmed);
        if (directId.HasValue)
        {
            var hit = await FetchSummaryHitAsync(directId.Value, ct);
            return hit is null ? [] : [hit];
        }

        // 2. Collect candidate BGG IDs (XML API2 if token configured, plus Wikidata P2339)
        var ids = new List<int>();
        var bggToken = configuration["Bgg:ApiToken"];
        if (!string.IsNullOrWhiteSpace(bggToken))
        {
            ids.AddRange(await SearchXmlApi2IdsAsync(trimmed, bggToken, ct));
        }

        if (ids.Count < 4)
        {
            var wikiIds = await SearchWikidataBggIdsAsync(trimmed, ct);
            foreach (var id in wikiIds)
            {
                if (!ids.Contains(id))
                    ids.Add(id);
            }
        }

        var topIds = ids.Distinct().Take(8).ToList();
        if (topIds.Count == 0)
            return [];

        var tasks = topIds.Select(id => FetchSummaryHitAsync(id, ct));
        var results = await Task.WhenAll(tasks);
        return results.Where(x => x is not null).Cast<BggSearchHitDto>().ToList();
    }

    public async Task<BggGameDetailDto?> GetGameDetailAsync(int bggId, CancellationToken ct)
    {
        var itemUrl = $"https://api.geekdo.com/api/geekitems?objecttype=thing&objectid={bggId}";
        var versionsUrl =
            $"https://api.geekdo.com/api/geekitem/linkeditems?linkdata_index=boardgameversion&objectid={bggId}&objecttype=thing&pageid=1&showcount=25";

        using var itemDoc = await GetJsonAsync(itemUrl, ct);
        if (itemDoc is null || !itemDoc.RootElement.TryGetProperty("item", out var item))
            return null;

        var name = GetString(item, "name") ?? $"BGG #{bggId}";
        var year = GetInt(item, "yearpublished");
        var minPlayers = GetInt(item, "minplayers");
        var maxPlayers = GetInt(item, "maxplayers");
        var minAge = GetInt(item, "minage");
        var minPlaytime = GetInt(item, "minplaytime");
        var maxPlaytime = GetInt(item, "maxplaytime");
        var durationMinutes = minPlaytime ?? maxPlaytime;
        int? maxDurationMinutes = minPlaytime.HasValue && maxPlaytime.HasValue && maxPlaytime.Value > minPlaytime.Value
            ? maxPlaytime.Value
            : null;
        var shortDesc = CleanHtml(GetString(item, "short_description"));
        var canonical = GetString(item, "canonical_link") ?? $"https://boardgamegeek.com/boardgame/{bggId}";
        var imageUrl = PickBestImage(item);

        var publishers = ExtractLinkNames(item, "boardgamepublisher", 20);
        var categories = ExtractLinkNames(item, "boardgamecategory", 20);
        var subdomains = ExtractLinkNames(item, "boardgamesubdomain", 10);
        var mechanics = ExtractLinkNames(item, "boardgamemechanic", 20);
        var suggestedMoods = MapToMoods(categories, subdomains, mechanics, minAge);

        var versions = new List<BggVersionDto>();
        using var versionsDoc = await GetJsonAsync(versionsUrl, ct);
        if (versionsDoc is not null
            && versionsDoc.RootElement.TryGetProperty("items", out var vItems)
            && vItems.ValueKind == JsonValueKind.Array)
        {
            foreach (var v in vItems.EnumerateArray())
            {
                var vid = GetInt(v, "objectid") ?? 0;
                var vName = GetString(v, "name");
                if (string.IsNullOrWhiteSpace(vName))
                    continue;

                var vYear = GetInt(v, "yearpublished");
                var vPubs = ExtractLinkNames(v, "boardgamepublisher", 5);
                var vLangs = ExtractLinkNames(v, "languages", 5);
                var vImg = PickBestImage(v);
                var vThumb = PickThumbImage(v) ?? vImg;

                versions.Add(new BggVersionDto(vid, vName, vYear, vPubs, vLangs, vImg, vThumb));
            }
        }

        versions = versions
            .OrderByDescending(ScoreVersion)
            .ThenByDescending(v => v.YearPublished ?? 0)
            .Take(20)
            .ToList();

        return new BggGameDetailDto(
            BggId: bggId,
            Name: name,
            YearPublished: year,
            MinPlayers: minPlayers,
            MaxPlayers: maxPlayers,
            MinAge: minAge,
            DurationMinutes: durationMinutes,
            MaxDurationMinutes: maxDurationMinutes,
            ShortDescription: shortDesc,
            ImageUrl: imageUrl,
            BggUrl: canonical,
            SuggestedMoods: suggestedMoods,
            Publishers: publishers,
            Categories: categories,
            Versions: versions);
    }

    private async Task<BggSearchHitDto?> FetchSummaryHitAsync(int bggId, CancellationToken ct)
    {
        var url = $"https://api.geekdo.com/api/geekitems?objecttype=thing&objectid={bggId}";
        using var doc = await GetJsonAsync(url, ct);
        if (doc is null || !doc.RootElement.TryGetProperty("item", out var item))
            return null;

        var name = GetString(item, "name");
        if (string.IsNullOrWhiteSpace(name))
            return null;

        return new BggSearchHitDto(
            BggId: bggId,
            Name: name,
            YearPublished: GetInt(item, "yearpublished"),
            ThumbnailUrl: PickThumbImage(item) ?? PickBestImage(item),
            ShortDescription: CleanHtml(GetString(item, "short_description")),
            BggUrl: GetString(item, "canonical_link") ?? $"https://boardgamegeek.com/boardgame/{bggId}");
    }

    private async Task<List<int>> SearchXmlApi2IdsAsync(string query, string token, CancellationToken ct)
    {
        try
        {
            var url = $"https://boardgamegeek.com/xmlapi2/search?query={Uri.EscapeDataString(query)}&type=boardgame";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.TryAddWithoutValidation("Authorization", $"Bearer {token}");
            using var res = await http.SendAsync(req, ct);
            if (!res.IsSuccessStatusCode)
                return [];

            var xml = await res.Content.ReadAsStringAsync(ct);
            var xdoc = XDocument.Parse(xml);
            return xdoc.Descendants("item")
                .Select(el => int.TryParse(el.Attribute("id")?.Value, out var id) ? id : 0)
                .Where(id => id > 0)
                .Take(8)
                .ToList();
        }
        catch (Exception ex)
        {
            logger.LogDebug(ex, "BGG XMLAPI2 search falló para '{Query}'.", query);
            return [];
        }
    }

    private async Task<List<int>> SearchWikidataBggIdsAsync(string query, CancellationToken ct)
    {
        try
        {
            var searchUrl =
                "https://www.wikidata.org/w/api.php?action=query&list=search&format=json&srlimit=8&srsearch=" +
                Uri.EscapeDataString($"{query} haswbstatement:P2339");

            using var searchDoc = await GetJsonAsync(searchUrl, ct);
            if (searchDoc is null
                || !searchDoc.RootElement.TryGetProperty("query", out var qEl)
                || !qEl.TryGetProperty("search", out var arr)
                || arr.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            var qids = arr.EnumerateArray()
                .Select(x => GetString(x, "title"))
                .Where(x => !string.IsNullOrWhiteSpace(x))
                .Cast<string>()
                .ToList();

            if (qids.Count == 0)
                return [];

            var entUrl =
                $"https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids={Uri.EscapeDataString(string.Join('|', qids))}";

            using var entDoc = await GetJsonAsync(entUrl, ct);
            if (entDoc is null || !entDoc.RootElement.TryGetProperty("entities", out var entities))
                return [];

            var bggIds = new List<int>();
            foreach (var qid in qids)
            {
                if (!entities.TryGetProperty(qid, out var ent)
                    || !ent.TryGetProperty("claims", out var claims)
                    || !claims.TryGetProperty("P2339", out var p2339)
                    || p2339.ValueKind != JsonValueKind.Array)
                {
                    continue;
                }

                foreach (var claim in p2339.EnumerateArray())
                {
                    if (claim.TryGetProperty("mainsnak", out var snak)
                        && snak.TryGetProperty("datavalue", out var dv)
                        && dv.TryGetProperty("value", out var valEl)
                        && int.TryParse(valEl.GetString(), out var bggId)
                        && bggId > 0)
                    {
                        bggIds.Add(bggId);
                        break;
                    }
                }
            }

            return bggIds;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Error buscando BGG IDs en Wikidata para '{Query}'.", query);
            return [];
        }
    }

    private async Task<JsonDocument?> GetJsonAsync(string url, CancellationToken ct)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.TryAddWithoutValidation("Accept", "application/json");
            using var res = await http.SendAsync(req, ct);
            if (!res.IsSuccessStatusCode)
                return null;

            await using var stream = await res.Content.ReadAsStreamAsync(ct);
            return await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        }
        catch (Exception ex)
        {
            logger.LogDebug(ex, "Error consultando {Url}", url);
            return null;
        }
    }

    private static int? TryExtractBggId(string input)
    {
        if (PureIdRegex().IsMatch(input) && int.TryParse(input, out var id) && id > 0)
            return id;

        var match = BggUrlIdRegex().Match(input);
        if (match.Success && int.TryParse(match.Groups[1].Value, out var urlId) && urlId > 0)
            return urlId;

        return null;
    }

    private static int ScoreVersion(BggVersionDto v)
    {
        var score = 0;
        if (v.Languages.Any(l => l.Contains("Spanish", StringComparison.OrdinalIgnoreCase)))
            score += 60;
        else if (v.Languages.Any(l => l.Contains("English", StringComparison.OrdinalIgnoreCase)))
            score += 35;

        if (v.Publishers.Any(p => PreferredPublishers.Any(pref => p.Contains(pref, StringComparison.OrdinalIgnoreCase))))
            score += 45;

        if (!string.IsNullOrWhiteSpace(v.ImageUrl))
            score += 15;

        return score;
    }

    private static List<string> MapToMoods(
        List<string> categories,
        List<string> subdomains,
        List<string> mechanics,
        int? minAge)
    {
        var all = categories.Concat(subdomains).Concat(mechanics).Select(x => x.ToLowerInvariant()).ToList();
        var moods = new List<string>();

        void Add(string m)
        {
            if (!moods.Contains(m)) moods.Add(m);
        }

        if (minAge >= 18 || all.Any(x => x.Contains("mature") || x.Contains("adult")))
            Add("Picante +18");
        if (all.Any(x => x.Contains("party")))
            Add("Party");
        if (all.Any(x => x.Contains("strategy") || x.Contains("economic") || x.Contains("abstract") || x.Contains("wargame") || x.Contains("thematic")))
            Add("Estrategia");
        if (all.Any(x => x.Contains("family") || x.Contains("children")))
            Add("Familiar");
        if (all.Any(x => x.Contains("card game") || x.Contains("hand management") || x.Contains("set collection")))
            Add("Cartas");
        if (all.Any(x => x.Contains("word game")))
            Add("Palabras");
        if (all.Any(x => x.Contains("trivia") || x.Contains("music")))
            Add("Trivia");
        if (all.Any(x => x.Contains("deduction") || x.Contains("bluffing") || x.Contains("hidden roles") || x.Contains("murder")))
            Add("Deducción");
        if (all.Any(x => x.Contains("real-time") || x.Contains("action / dexterity") || x.Contains("speed")))
            Add("Rapidez");

        if (moods.Count == 0)
            Add("Casual");

        return moods.Take(3).ToList();
    }

    private static List<string> ExtractLinkNames(JsonElement element, string linkKey, int limit)
    {
        if (!element.TryGetProperty("links", out var links)
            || !links.TryGetProperty(linkKey, out var arr)
            || arr.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        return arr.EnumerateArray()
            .Select(x => GetString(x, "name"))
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Cast<string>()
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(limit)
            .ToList();
    }

    private static string? PickBestImage(JsonElement el)
    {
        if (el.TryGetProperty("images", out var imgs) && imgs.ValueKind == JsonValueKind.Object)
        {
            return GetString(imgs, "original")
                ?? GetString(imgs, "previewthumb")
                ?? GetString(imgs, "square200")
                ?? GetString(imgs, "thumb");
        }
        return GetString(el, "imageurl@2x") ?? GetString(el, "imageurl");
    }

    private static string? PickThumbImage(JsonElement el)
    {
        if (el.TryGetProperty("images", out var imgs) && imgs.ValueKind == JsonValueKind.Object)
        {
            return GetString(imgs, "square200")
                ?? GetString(imgs, "thumb")
                ?? GetString(imgs, "previewthumb");
        }
        return GetString(el, "imageurl");
    }

    private static string? GetString(JsonElement el, string prop)
    {
        if (!el.TryGetProperty(prop, out var v))
            return null;
        return v.ValueKind switch
        {
            JsonValueKind.String => v.GetString(),
            JsonValueKind.Number => v.GetRawText(),
            _ => null
        };
    }

    private static int? GetInt(JsonElement el, string prop)
    {
        var s = GetString(el, prop);
        return int.TryParse(s, out var n) && n > 0 ? n : null;
    }

    private static string? CleanHtml(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;
        var decoded = WebUtility.HtmlDecode(raw).Trim();
        return decoded.Length > 550 ? decoded[..550].TrimEnd() + "…" : decoded;
    }
}
