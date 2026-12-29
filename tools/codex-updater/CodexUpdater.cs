// AI 대시보드(lib/updates.js)의 Codex CLI·앱 업데이트만 떼어 낸 단독 실행 파일.
// CLI 는 공개 npm(config.json 에 사내 Nexus 가 있고 응답하면 그 npm 저장소)에서 받고, 앱은 OpenAI 가 직접 배포하는 MSIX 로 설치한다.
// 창에서 현재·최신 버전을 보고, 원할 때 항목별로 업데이트한다.
// Windows 에 기본으로 있는 .NET Framework 4.x 의 csc 로 빌드한다(build.cmd). C# 5 문법만 쓴다.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Xml;

[assembly: System.Reflection.AssemblyTitle("Codex Updater")]
[assembly: System.Reflection.AssemblyProduct("AI Dashboard Codex Updater")]
[assembly: System.Reflection.AssemblyCompany("AI Dashboard")]
[assembly: System.Reflection.AssemblyVersion("1.1.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.1.0.0")]

class Item
{
    public string Name;
    public string Current;
    public string Latest;
    public string Problem;
    // report 로 진행 상황을 알리고, 끝나면 결과 문구를 돌려준다. 실패하면 예외를 던진다.
    public Func<Action<string>, string> Update;

    public bool Needed
    {
        get { return Problem == null && (Current == null || Core.CompareVersions(Current, Latest) < 0); }
    }
}

class NpmSource
{
    // 쓸 수 있는 npm 저장소가 없으면 null
    public string Registry;
    public string Label;
}

class ExecResult
{
    public int Code;
    public string Out;
    public string Err;
}

static class Core
{
    const string CliPackage = "@openai/codex";
    const string AppPackage = "OpenAI.Codex";
    // 스토어판과 직접 배포판이 같은 게시자다. 매니페스트의 게시자가 다르면 설치하지 않는다.
    // Add-AppxPackage 는 서명이 이 게시자와 맞고 신뢰할 수 있는지 확인한다.
    const string AppPublisher = "CN=50BDFD77-8903-4850-9FFE-6E8522F64D5B";
    const string CodexFeeds = "https://persistent.oaistatic.com/codex-app-prod/";
    const string PublicNpm = "https://registry.npmjs.org/";
    // 작고 바뀔 일 없는 패키지. 저장소가 이 패키지 문서를 돌려주는지로 npm 저장소인지 판별한다.
    const string ProbePackage = "is-number";
    const string NpmAccept = "application/vnd.npm.install-v1+json";

    const int CommandTimeoutMs = 10 * 60 * 1000;
    const int MB = 1024 * 1024;

    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

    // 화면의 로그 창에 한 줄 남긴다. 아무 스레드에서나 부른다.
    public static Action<string> Log = delegate { };

    // ── 망 판별 ──────────────────────────────────────────────

    // Nexus 가 답하면 업무망으로 보고 공개 npm 은 두드리지 않는다. Nexus 설정이 없으면 공개 npm 만 쓴다.
    // 다른 회사 프록시의 차단 페이지를 받아들이지 않도록 진짜 패키지 문서가 올 때만 된다고 본다.
    public static NpmSource DetectSource()
    {
        string nexus = NexusRegistry();
        if (nexus != null)
        {
            string failure = NpmAnswers(nexus, 5000);
            if (failure == null)
            {
                Log("사내 Nexus 사용: " + nexus);
                return new NpmSource { Registry = nexus, Label = "사내 Nexus" };
            }
            Log("Nexus 응답 없음: " + failure);
        }
        string publicFailure = NpmAnswers(PublicNpm, 3000);
        if (publicFailure == null)
        {
            Log("인터넷(공개 npm) 사용: " + PublicNpm);
            return new NpmSource { Registry = PublicNpm, Label = "인터넷" };
        }
        Log("공개 npm 응답 없음: " + publicFailure);
        return new NpmSource { Registry = null, Label = "망 확인 실패" };
    }

    // 대시보드의 config.json 을 그대로 쓴다. exe 옆에 있으면 그것을, 없으면 빌드할 때 넣은 것(build.cmd)을 읽는다.
    static string ConfigText()
    {
        string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "config.json");
        if (File.Exists(file)) return File.ReadAllText(file, Encoding.UTF8);
        using (var stream = typeof(Core).Assembly.GetManifestResourceStream("config.json"))
        {
            if (stream == null) return "{}";
            using (var reader = new StreamReader(stream, Encoding.UTF8)) return reader.ReadToEnd();
        }
    }

    // Nexus 설정이 없으면 null
    static string NexusRegistry()
    {
        var nexus = Child(Json.Deserialize<Dictionary<string, object>>(ConfigText()), "nexus");
        object value;
        string url = nexus != null && nexus.TryGetValue("url", out value) ? value as string : null;
        if (string.IsNullOrEmpty(url)) return null;
        string repository = nexus.TryGetValue("npmRepository", out value) && value is string ? (string)value : "npm-group";
        return url.TrimEnd('/') + "/repository/" + repository + "/";
    }

    static string NpmAnswers(string registry, int timeoutMs)
    {
        try
        {
            var doc = GetJson(registry + ProbePackage, timeoutMs, NpmAccept);
            object name;
            return doc.TryGetValue("name", out name) && (name as string) == ProbePackage ? null : "패키지 문서가 아님";
        }
        catch (Exception ex)
        {
            return ex.Message;
        }
    }

    // ── Codex CLI ────────────────────────────────────────────

    public static Item CheckCli(NpmSource source)
    {
        var item = new Item { Name = "Codex CLI" };
        item.Current = CodexCliVersion();
        if (!CommandExists("npm"))
        {
            item.Problem = "Node.js(npm) 가 없어 설치할 수 없습니다. Node.js 를 먼저 설치하세요";
            return item;
        }
        if (source.Registry == null)
        {
            item.Problem = "응답하는 npm 저장소가 없습니다";
            return item;
        }
        try
        {
            item.Latest = InstallableCodexVersion(NpmDocument(source.Registry, CliPackage));
        }
        catch (Exception ex)
        {
            item.Problem = "최신 버전 확인 실패: " + ex.Message;
            Log("Codex CLI " + item.Problem);
            return item;
        }
        string registry = source.Registry;
        string version = item.Latest;
        item.Update = report => UpdateCli(registry, version, report);
        return item;
    }

    static string CodexCliVersion()
    {
        var r = Exec("cmd.exe", "/d /c codex --version", 20000);
        return r.Code == 0 ? ParseVersion(r.Out) : null;
    }

    // Nexus 는 dist-tags 단독 경로를 지원하지 않는 저장소가 있어서 패키지 문서에서 읽는다.
    static Dictionary<string, object> NpmDocument(string registry, string packageName)
    {
        return GetJson(registry + packageName.Replace("/", "%2f"), 30000, NpmAccept);
    }

    static Dictionary<string, object> Child(Dictionary<string, object> parent, string key)
    {
        object value;
        return parent != null && parent.TryGetValue(key, out value) ? value as Dictionary<string, object> : null;
    }

    // 대시보드 lib/versions.js 의 installableCodexVersion 과 같다.
    // @openai/codex 는 껍데기 패키지가 먼저 올라오고 플랫폼별 실행 파일(0.174.0-win32-x64 같은 버전)은 몇 분 뒤에 올라온다.
    // 그 사이에 latest 를 설치하면 npm 은 성공으로 끝나지만 codex 는 실행되지 않고 잘 돌던 이전 버전은 이미 지워진다.
    // 그래서 이 PC 용 실행 파일이 저장소에 있는 가장 높은 정식 버전을 고른다.
    static string InstallableCodexVersion(Dictionary<string, object> doc)
    {
        object latestValue;
        var tags = Child(doc, "dist-tags");
        if (tags == null || !tags.TryGetValue("latest", out latestValue) || !(latestValue is string))
            throw new Exception("latest 태그 없음");
        string latest = (string)latestValue;
        var versions = Child(doc, "versions") ?? new Dictionary<string, object>();
        string arch = (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "")
            .Equals("ARM64", StringComparison.OrdinalIgnoreCase) ? "arm64" : "x64";
        Func<string, bool> ready = version =>
        {
            object alias;
            var optional = Child(Child(versions, version), "optionalDependencies");
            if (optional == null || !optional.TryGetValue(CliPackage + "-win32-" + arch, out alias)) return true;
            // 플랫폼 패키지를 같은 이름의 다른 버전으로 두지 않는 버전은 여기서 확인할 수 없으니 그대로 믿는다.
            var m = Regex.Match(alias as string ?? "", "^npm:" + Regex.Escape(CliPackage) + "@(.+)$");
            return !m.Success || versions.ContainsKey(m.Groups[1].Value);
        };
        if (ready(latest)) return latest;
        string fallback = versions.Keys
            .Where(v => Regex.IsMatch(v, @"^\d+(\.\d+)+$") && CompareVersions(v, latest) < 0 && ready(v))
            .OrderBy(v => v, Comparer<string>.Create(CompareVersions))
            .LastOrDefault();
        if (fallback == null) throw new Exception(latest + " 의 Windows 실행 파일이 아직 없음");
        Log(CliPackage + " " + latest + " 은 win32-" + arch + " 실행 파일이 아직 없어 " + fallback + " 을 최신으로 봄");
        return fallback;
    }

    // Windows 는 실행 중인 exe 를 덮어쓰지 못해서 npm 이 EBUSY 로 멈추고 패키지가 반쯤 바뀐 채 남는다.
    // 그래서 npm 전역 폴더의 @openai/codex 에서 도는 프로세스가 있으면 설치하지 않는다.
    static List<string> RunningCli()
    {
        var root = Exec("cmd.exe", "/d /c npm root -g", 20000);
        if (root.Code != 0) throw new Exception("npm 전역 폴더를 찾지 못했습니다");
        string dir = Path.Combine(root.Out.Trim(), "@openai", "codex") + "\\";
        return PowerShellJsonList(
            "$dir = " + Quote(dir) + "; " +
            "ConvertTo-Json -Compress -InputObject @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) } | " +
            "ForEach-Object { $_.Path } | Sort-Object -Unique)");
    }

    static string UpdateCli(string registry, string version, Action<string> report)
    {
        report("실행 중인 codex 확인 중");
        var running = RunningCli();
        if (running.Count > 0)
        {
            Log("실행 중인 codex:\r\n  " + string.Join("\r\n  ", running));
            throw new Exception("codex 가 켜져 있습니다. 열린 터미널·에디터의 codex 세션을 모두 끈 뒤 다시 누르세요");
        }

        // latest 가 아니라 화면에 보인 그 버전을 고정해서 받는다.
        string command = "npm install -g " + CliPackage + "@" + version + " --registry " + registry;
        report("npm 으로 설치 중");
        Log("> " + command);
        int code = ExecStreaming("cmd.exe", "/d /c " + command, CommandTimeoutMs);
        if (code != 0) throw new Exception("npm install 이 실패했습니다 (exit " + code + "). 로그를 확인하세요");

        // npm 의 @openai/codex 는 codex.js 껍데기이고 codex.exe 는 선택 의존성 @openai/codex-win32-x64 에 있다.
        // npm 은 선택 의존성을 못 받아도 성공으로 끝내므로 실제로 실행해 본다.
        var check = Exec("cmd.exe", "/d /c codex --version", 20000);
        if (check.Code != 0)
        {
            Log(check.Out + check.Err);
            if ((check.Out + check.Err).Contains("Missing optional dependency"))
                throw new Exception("Windows 실행 파일(@openai/codex-win32-x64)이 빠졌습니다. Nexus 캐시를 확인한 뒤 다시 누르세요");
            throw new Exception("설치는 끝났지만 codex 가 실행되지 않습니다");
        }
        return ParseVersion(check.Out) + " 설치 완료";
    }

    // ── Codex 앱 ─────────────────────────────────────────────

    public static Item CheckApp()
    {
        var item = new Item { Name = "Codex 앱" };
        item.Current = InstalledAppVersion();
        try
        {
            var feed = GetJson(CodexFeeds + "windows-release.json", 15000, null);
            item.Latest = feed.ContainsKey("packageVersion") ? feed["packageVersion"] as string : null;
            string url = null;
            var packages = feed.ContainsKey("packages") ? feed["packages"] as System.Collections.ArrayList : null;
            if (packages != null)
            {
                foreach (var entry in packages.OfType<Dictionary<string, object>>())
                {
                    if (entry.ContainsKey("architecture") && (entry["architecture"] as string) == "x64" && entry.ContainsKey("downloadUrl"))
                        url = entry["downloadUrl"] as string;
                }
            }
            if (item.Latest == null || url == null) throw new Exception("packageVersion 또는 x64 downloadUrl 없음");
            // 받아 온 값이 파일 경로와 관리자 권한 명령에 들어간다.
            if (!Regex.IsMatch(item.Latest, @"\A[0-9]+(\.[0-9]+)+\z")) throw new Exception("버전 형식 아님");
            string version = item.Latest;
            item.Update = report => UpdateApp(version, url, report);
        }
        catch (Exception ex)
        {
            item.Problem = "최신 버전 확인 실패: " + ex.Message;
            Log("Codex 앱 " + item.Problem);
        }
        return item;
    }

    static string InstalledAppVersion()
    {
        var r = PowerShell("(Get-AppxPackage -Name '" + AppPackage + "' | Select-Object -First 1).Version", 60000);
        string version = r.Code == 0 ? r.Out.Trim() : "";
        return version == "" ? null : version;
    }

    // 패키지 폴더에서 도는 앱 프로세스. 패키지가 함께 설치하는 Windows 서비스는 빼고 본다.
    static List<string> RunningApp()
    {
        return PowerShellJsonList(
            "$loc = (Get-AppxPackage -Name '" + AppPackage + "' | Select-Object -First 1).InstallLocation; " +
            "if (-not $loc) { '[]'; exit } " +
            "$svc = @(Get-CimInstance Win32_Service | Where-Object { $_.PathName -like ('*' + $loc + '*') } | ForEach-Object { $_.ProcessId }); " +
            "ConvertTo-Json -Compress -InputObject @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($loc) -and $svc -notcontains $_.Id } | " +
            "ForEach-Object { $_.Path } | Sort-Object -Unique)");
    }

    // 관리자 그룹에 든 계정인지. 권한을 올리지 않은 상태에서도 whoami 는 그 그룹(S-1-5-32-544)을 보여 준다.
    static bool CanElevate()
    {
        return Exec(Path.Combine(Environment.SystemDirectory, "whoami.exe"), "/groups", 20000).Out.Contains("S-1-5-32-544");
    }

    // 앱에 localSystem 서비스가 들어 있어서, 처음 설치할 때는 관리자 권한이 없으면 Windows 가 0x80073D28 로 거부한다.
    // 이미 설치된 앱의 업데이트는 권한 없이 되므로 새 설치만 승인(UAC)을 받는다.
    static string UpdateApp(string version, string url, Action<string> report)
    {
        report("실행 중인 앱 확인 중");
        if (RunningApp().Count > 0)
            throw new Exception("Codex 앱이 켜져 있습니다. 트레이까지 완전히 종료한 뒤 다시 누르세요");

        bool elevate = InstalledAppVersion() == null;
        if (elevate && !CanElevate())
            throw new Exception("새로 설치하려면 이 PC 의 관리자 권한이 필요합니다. PC 관리자에게 설치를 요청하세요");

        string file = Path.Combine(Path.GetTempPath(), AppPackage + "-" + version + ".msix");
        try
        {
            // 승인 창은 2분쯤 지나면 저절로 닫히고 그러면 다시 받아야 해서, 자리를 비우지 않게 미리 알린다.
            Download(url, file, version, elevate ? text => report(text + " · 끝나면 관리자 승인 창이 뜹니다") : report);
            VerifyMsix(file, version);
            Log("매니페스트 확인: " + AppPackage + " " + version + ", " + AppPublisher);
            report(version + " 설치 중" + (elevate ? " · 관리자 승인 창에서 [예]를 누르세요" : ""));
            Log("> Add-AppxPackage -ForceApplicationShutdown" + (elevate ? " (관리자 승인 요청)" : ""));
            AddAppx(file, elevate);
        }
        finally
        {
            try { File.Delete(file); } catch (Exception) { }
        }
        string now = InstalledAppVersion();
        if (now == null || CompareVersions(now, version) < 0)
            throw new Exception("설치했지만 아직 " + (now ?? "없음") + " 으로 등록돼 있습니다");
        return now + " 설치 완료";
    }

    // 관리자 권한으로 띄운 프로세스의 출력은 받아 올 수 없어서, 오류 코드(HRESULT)를 종료 코드로 돌려받는다.
    // PSModulePath 를 Windows 폴더로 좁히지 않으면, 사용자 폴더에 심어 둔 가짜 Appx 모듈이 관리자 권한으로 실행된다.
    // 앱이 꺼져 있으니 -ForceApplicationShutdown 은 패키지 서비스만 멈추고 바로 새 버전을 등록한다.
    static void AddAppx(string file, bool elevate)
    {
        string script = "$env:PSModulePath = $PSHOME + '\\Modules'; " +
                        "try { Add-AppxPackage -Path " + Quote(file) + " -ForceApplicationShutdown -ErrorAction Stop } " +
                        "catch { exit $_.Exception.GetBaseException().HResult }";
        var start = new ProcessStartInfo(
            Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
            "-NoProfile -NonInteractive -Command \"" + script + "\"")
        {
            UseShellExecute = true,
            Verb = elevate ? "runas" : "",
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        try
        {
            using (var p = Process.Start(start))
            {
                if (!p.WaitForExit(CommandTimeoutMs))
                {
                    try { p.Kill(); } catch (Exception) { }
                    throw new Exception("Add-AppxPackage 시간 초과");
                }
                if (p.ExitCode != 0)
                    throw new Exception(string.Format("0x{0:X8} {1}", p.ExitCode, new System.ComponentModel.Win32Exception(p.ExitCode).Message));
            }
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            Log(ex.Message);
            throw new Exception(elevate ? "관리자 승인을 받지 못했습니다. 다시 눌러 승인 창에서 [예]를 누르세요" : "설치를 시작하지 못했습니다");
        }
    }

    // Codex MSIX 는 700MB 가 넘는다.
    static void Download(string url, string file, string version, Action<string> report)
    {
        Log("받기: " + url);
        using (var res = Request(url, 60000, null))
        using (var body = res.GetResponseStream())
        using (var output = File.Create(file))
        {
            long total = res.ContentLength;
            string of = total > 0 ? " / " + (total / MB) + "MB" : "MB";
            var buffer = new byte[MB];
            long received = 0;
            long shown = -1;
            int read;
            report(version + " 받는 중");
            while ((read = body.Read(buffer, 0, buffer.Length)) > 0)
            {
                output.Write(buffer, 0, read);
                received += read;
                long mb = received / MB;
                if (mb >= shown + 10)
                {
                    shown = mb;
                    report(version + " 받는 중 " + mb + of);
                }
            }
            Log((received / MB) + "MB 받음");
            if (total > 0 && received != total) throw new Exception("다운로드가 중간에 끊겼습니다");
        }
    }

    // 받은 패키지가 정말 Codex 앱의 그 버전인지 매니페스트로 확인한다.
    static void VerifyMsix(string file, string version)
    {
        XmlDocument doc = new XmlDocument();
        using (var zip = ZipFile.OpenRead(file))
        {
            var entry = zip.GetEntry("AppxManifest.xml");
            if (entry == null) throw new Exception("받은 파일에 AppxManifest.xml 이 없습니다");
            using (var stream = entry.Open()) doc.Load(stream);
        }
        var identity = doc.DocumentElement.ChildNodes.OfType<XmlElement>().FirstOrDefault(e => e.LocalName == "Identity");
        if (identity == null) throw new Exception("매니페스트에 Identity 가 없습니다");
        string name = identity.GetAttribute("Name");
        string publisher = identity.GetAttribute("Publisher");
        string packageVersion = identity.GetAttribute("Version");
        if (name != AppPackage || publisher != AppPublisher || CompareVersions(packageVersion, version) != 0)
            throw new Exception(string.Format("받은 패키지가 예상과 다릅니다 ({0}, {1}, {2})", name, publisher, packageVersion));
    }

    // ── 공통 ─────────────────────────────────────────────────

    // 시스템 프록시와 Windows 인증서 저장소(사내 CA)를 따른다.
    static HttpWebResponse Request(string url, int timeoutMs, string accept)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.Timeout = timeoutMs;
        req.ReadWriteTimeout = timeoutMs;
        req.UserAgent = "codex-updater";
        req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
        if (accept != null) req.Accept = accept;
        if (req.Proxy != null) req.Proxy.Credentials = CredentialCache.DefaultCredentials;
        try
        {
            return (HttpWebResponse)req.GetResponse();
        }
        catch (WebException ex)
        {
            var res = ex.Response as HttpWebResponse;
            if (res != null) throw new Exception("HTTP " + (int)res.StatusCode);
            throw new Exception(ex.Message);
        }
    }

    static Dictionary<string, object> GetJson(string url, int timeoutMs, string accept)
    {
        using (var res = Request(url, timeoutMs, accept))
        using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
        {
            return Json.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
        }
    }

    static bool CommandExists(string name)
    {
        return Exec("where.exe", name, 20000).Code == 0;
    }

    static ExecResult PowerShell(string script, int timeoutMs)
    {
        // 스크립트에 큰따옴표를 넣지 않는다. 값은 Quote 로 작은따옴표 문자열로 넘긴다.
        string full = "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; " +
                      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; " + script;
        return Exec("powershell.exe", "-NoProfile -NonInteractive -Command \"" + full + "\"", timeoutMs);
    }

    static List<string> PowerShellJsonList(string script)
    {
        var r = PowerShell(script, 60000);
        if (r.Code != 0) throw new Exception("실행 중인 프로세스를 확인하지 못했습니다: " + LastLine(r.Err));
        string text = r.Out.Trim();
        return text == "" ? new List<string>() : Json.Deserialize<List<string>>(text);
    }

    static string Quote(string value)
    {
        if (value.Contains("\"")) throw new ArgumentException("경로에 큰따옴표가 있습니다: " + value);
        // PowerShell 은 둥근 따옴표도 작은따옴표로 읽는다.
        return "'" + Regex.Replace(value, "['\u2018-\u201b]", "$0$0") + "'";
    }

    static ProcessStartInfo Hidden(string file, string arguments)
    {
        return new ProcessStartInfo(file, arguments)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
    }

    static ExecResult Exec(string file, string arguments, int timeoutMs)
    {
        try
        {
            using (var p = Process.Start(Hidden(file, arguments)))
            {
                Task<string> stdout = p.StandardOutput.ReadToEndAsync();
                Task<string> stderr = p.StandardError.ReadToEndAsync();
                if (!p.WaitForExit(timeoutMs))
                {
                    try { p.Kill(); } catch (Exception) { }
                    return new ExecResult { Code = -1, Out = "", Err = "시간 초과" };
                }
                p.WaitForExit();
                return new ExecResult { Code = p.ExitCode, Out = stdout.Result, Err = stderr.Result };
            }
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            return new ExecResult { Code = -1, Out = "", Err = ex.Message };
        }
    }

    // 출력을 한 줄씩 로그 창에 흘린다(npm 진행 상황).
    static int ExecStreaming(string file, string arguments, int timeoutMs)
    {
        using (var p = new Process { StartInfo = Hidden(file, arguments) })
        {
            DataReceivedEventHandler forward = (sender, e) => { if (!string.IsNullOrEmpty(e.Data)) Log("  " + e.Data); };
            p.OutputDataReceived += forward;
            p.ErrorDataReceived += forward;
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            if (!p.WaitForExit(timeoutMs))
            {
                try { p.Kill(); } catch (Exception) { }
                return -1;
            }
            p.WaitForExit();
            return p.ExitCode;
        }
    }

    static string ParseVersion(string text)
    {
        var m = Regex.Match(text ?? "", @"\d+(?:\.\d+)+");
        return m.Success ? m.Value : null;
    }

    // 4.4212.0 과 4.4212.0.0 처럼 자릿수가 달라도 같은 버전으로 본다.
    public static int CompareVersions(string a, string b)
    {
        var left = ParseVersion(a).Split('.').Select(long.Parse).ToArray();
        var right = ParseVersion(b).Split('.').Select(long.Parse).ToArray();
        for (int i = 0; i < Math.Max(left.Length, right.Length); i++)
        {
            long diff = (i < left.Length ? left[i] : 0) - (i < right.Length ? right[i] : 0);
            if (diff != 0) return Math.Sign(diff);
        }
        return 0;
    }

    static string LastLine(string text)
    {
        var lines = (text ?? "").Split('\n').Select(l => l.Trim()).Where(l => l != "").ToArray();
        return lines.Length > 0 ? lines[lines.Length - 1] : "";
    }
}

// ── 화면 ─────────────────────────────────────────────────────
// 대시보드(public/style.css)의 색과 타일 배치를 따른다.

static class Theme
{
    public static readonly Color Bg = ColorTranslator.FromHtml("#0a0908");
    public static readonly Color Surface = ColorTranslator.FromHtml("#110e0c");
    public static readonly Color Line = ColorTranslator.FromHtml("#2b221d");
    public static readonly Color Accent = ColorTranslator.FromHtml("#f0805a");
    public static readonly Color AccentSoft = ColorTranslator.FromHtml("#32201a");
    public static readonly Color Text = ColorTranslator.FromHtml("#efe7e1");
    public static readonly Color Muted = ColorTranslator.FromHtml("#9a8e86");
    public static readonly Color Good = ColorTranslator.FromHtml("#7fc8a0");
    public static readonly Color Warning = ColorTranslator.FromHtml("#e8c15a");
    public static readonly Color Critical = ColorTranslator.FromHtml("#ff8f7a");
    public static readonly Color Codex = ColorTranslator.FromHtml("#3a8fd0");

    public static readonly string Sans = Pick("Pretendard", "Malgun Gothic");
    public static readonly string Mono = Pick("Cascadia Mono", "Consolas");

    static string Pick(string preferred, string fallback)
    {
        using (var fonts = new InstalledFontCollection())
            return fonts.Families.Any(f => f.Name == preferred) ? preferred : fallback;
    }
}

class Tile
{
    public Label Version;
    public Label Status;
    public Label Message;
    public Button Action;
    public Item Item;
}

class MainForm : Form
{
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    readonly Label network;
    readonly Button refresh;
    readonly Tile cli;
    readonly Tile app;
    readonly TextBox log;
    readonly ToolTip tips = new ToolTip();
    readonly Font versionFont = new Font(Theme.Mono, 10F, FontStyle.Bold);
    readonly Font missingFont = new Font(Theme.Sans, 10F);
    bool busy;

    public MainForm()
    {
        SuspendLayout();
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "Codex 업데이트";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Theme.Bg;
        ForeColor = Theme.Text;
        Font = new Font(Theme.Sans, 10F);
        ClientSize = new Size(640, 420);
        MinimumSize = new Size(560, 360);
        StartPosition = FormStartPosition.CenterScreen;

        var root = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 6 };
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 1));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 1));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 30));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        Controls.Add(root);

        // 위 막대: 제목, 망, 새로고침
        var top = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 3, Padding = new Padding(16, 8, 16, 8), Margin = Padding.Empty };
        top.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        top.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        top.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        var brand = new Label { Text = "Codex 업데이트", ForeColor = Theme.Accent, Font = new Font(Theme.Sans, 12.5F, FontStyle.Bold), AutoSize = true, Anchor = AnchorStyles.Left };
        network = new Label { Text = "", ForeColor = Theme.Muted, Font = new Font(Theme.Mono, 9F), AutoSize = true, Anchor = AnchorStyles.Right, Margin = new Padding(0, 0, 12, 0) };
        refresh = MakeButton("새로고침");
        refresh.Anchor = AnchorStyles.Right;
        refresh.Click += async (s, e) => await RefreshAsync(true);
        top.Controls.Add(brand, 0, 0);
        top.Controls.Add(network, 1, 0);
        top.Controls.Add(refresh, 2, 0);
        root.Controls.Add(top, 0, 0);
        root.Controls.Add(Separator(), 0, 1);

        // 타일
        var tiles = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, AutoSize = true, Padding = new Padding(16, 10, 16, 12), Margin = Padding.Empty };
        tiles.Controls.Add(new Label { Text = "버전", ForeColor = Theme.Muted, Font = new Font(Theme.Sans, 9F, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 0, 0, 6) });
        cli = AddTile(tiles, "Codex CLI");
        tiles.Controls.Add(Separator());
        app = AddTile(tiles, "Codex 앱");
        root.Controls.Add(tiles, 0, 2);
        root.Controls.Add(Separator(), 0, 3);

        root.Controls.Add(new Label { Text = "로그", ForeColor = Theme.Muted, Font = new Font(Theme.Sans, 9F, FontStyle.Bold), Dock = DockStyle.Fill, TextAlign = ContentAlignment.BottomLeft, Padding = new Padding(13, 0, 0, 4) }, 0, 4);
        log = new TextBox
        {
            Multiline = true,
            ReadOnly = true,
            ScrollBars = ScrollBars.Vertical,
            BorderStyle = BorderStyle.None,
            BackColor = Theme.Surface,
            ForeColor = Theme.Muted,
            Font = new Font(Theme.Mono, 9F),
            Dock = DockStyle.Fill,
            Margin = new Padding(16, 0, 16, 16),
        };
        root.Controls.Add(log, 0, 5);
        ResumeLayout(false);

        Core.Log = AppendLog;
        Shown += async (s, e) => await RefreshAsync(true);
        FormClosing += OnClosing;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        // Windows 11 의 어두운 제목 표시줄. 지원하지 않는 Windows 에서는 아무 일도 없다.
        int dark = 1;
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
    }

    Tile AddTile(TableLayoutPanel parent, string name)
    {
        var row = new TableLayoutPanel { Dock = DockStyle.Top, ColumnCount = 5, RowCount = 2, AutoSize = true, Margin = Padding.Empty, Padding = new Padding(0, 4, 0, 4) };
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 18));
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 84));
        row.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
        row.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        var tile = new Tile
        {
            Version = Cell("…", Theme.Text, versionFont),
            Status = Cell("", Theme.Muted, new Font(Theme.Sans, 9.5F)),
            Message = new Label { AutoSize = true, ForeColor = Theme.Muted, Font = new Font(Theme.Sans, 9F), Margin = new Padding(0, 0, 0, 4), MaximumSize = new Size(560, 0), Visible = false },
            Action = MakeButton("업데이트"),
        };
        tile.Action.Anchor = AnchorStyles.Right;
        tile.Action.Visible = false;
        tile.Action.Click += async (s, e) => await UpdateAsync(tile);

        row.Controls.Add(Cell("●", Theme.Codex, new Font(Theme.Sans, 8F)), 0, 0);
        row.Controls.Add(Cell(name, Theme.Text, new Font(Theme.Sans, 10.5F)), 1, 0);
        row.Controls.Add(tile.Version, 2, 0);
        row.Controls.Add(tile.Status, 3, 0);
        row.Controls.Add(tile.Action, 4, 0);
        row.Controls.Add(tile.Message, 1, 1);
        row.SetColumnSpan(tile.Message, 4);
        parent.Controls.Add(row);
        return tile;
    }

    static Label Cell(string text, Color color, Font font)
    {
        return new Label { Text = text, ForeColor = color, Font = font, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true, Margin = Padding.Empty };
    }

    static Control Separator()
    {
        return new Panel { BackColor = Theme.Line, Height = 1, Dock = DockStyle.Fill, Margin = Padding.Empty };
    }

    static Button MakeButton(string text)
    {
        var button = new Button
        {
            Text = text,
            FlatStyle = FlatStyle.Flat,
            ForeColor = Theme.Text,
            BackColor = Theme.Bg,
            Font = new Font(Theme.Sans, 9F),
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(6, 1, 6, 1),
            Cursor = Cursors.Hand,
            UseVisualStyleBackColor = false,
        };
        button.FlatAppearance.BorderColor = Theme.Line;
        button.FlatAppearance.MouseOverBackColor = Theme.AccentSoft;
        button.FlatAppearance.MouseDownBackColor = Theme.AccentSoft;
        return button;
    }

    void AppendLog(string line)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(new Action<string>(AppendLog), line); } catch (InvalidOperationException) { }
            return;
        }
        log.AppendText(DateTime.Now.ToString("HH:mm:ss") + "  " + line.TrimEnd().Replace("\n", "\r\n          ") + "\r\n");
    }

    // clearMessages 가 false 면 업데이트 결과 문구를 남긴 채 버전만 다시 읽는다.
    async Task RefreshAsync(bool clearMessages)
    {
        busy = true;
        SetButtonsEnabled(false);
        network.Text = "망 확인 중";
        foreach (var tile in new[] { cli, app })
        {
            tile.Status.Text = "확인 중";
            tile.Status.ForeColor = Theme.Muted;
            if (clearMessages) SetMessage(tile, "", Theme.Muted);
        }
        AppendLog("버전 확인");
        NpmSource source = null;
        Item cliItem = null;
        Item appItem = null;
        try
        {
            await Task.Run(() =>
            {
                // 앱 버전은 망 판별과 상관없어서 같이 읽는다.
                var appTask = Task.Run(() => Core.CheckApp());
                source = Core.DetectSource();
                cliItem = Core.CheckCli(source);
                appItem = appTask.Result;
            });
        }
        catch (Exception ex)
        {
            AppendLog("버전 확인 실패: " + (ex.InnerException ?? ex).Message);
        }
        if (IsDisposed) return;
        network.Text = source != null ? source.Label : "망 확인 실패";
        tips.SetToolTip(network, source != null && source.Registry != null ? source.Registry : "");
        Render(cli, cliItem);
        Render(app, appItem);
        busy = false;
        SetButtonsEnabled(true);
    }

    void Render(Tile tile, Item item)
    {
        tile.Item = item;
        tile.Action.Visible = false;
        if (item == null)
        {
            tile.Version.Text = "?";
            tile.Status.Text = "⚠ 확인 실패";
            tile.Status.ForeColor = Theme.Critical;
            return;
        }
        tile.Version.Text = item.Current ?? "설치 안 됨";
        tile.Version.ForeColor = item.Current == null ? Theme.Muted : Theme.Text;
        tile.Version.Font = item.Current == null ? missingFont : versionFont;
        tips.SetToolTip(tile.Version, item.Current ?? "");
        if (item.Problem != null)
        {
            tile.Status.Text = "⚠ 확인 필요";
            tile.Status.ForeColor = Theme.Critical;
            SetMessage(tile, item.Problem, Theme.Critical);
        }
        else if (item.Needed)
        {
            tile.Status.Text = "↑ " + item.Latest;
            tile.Status.ForeColor = Theme.Warning;
            tile.Action.Text = item.Current == null ? "설치" : "업데이트";
            tile.Action.ForeColor = Theme.Warning;
            tile.Action.FlatAppearance.BorderColor = Theme.Warning;
            tile.Action.Visible = true;
        }
        else
        {
            tile.Status.Text = "✓ 최신";
            tile.Status.ForeColor = Theme.Good;
        }
        tips.SetToolTip(tile.Status, item.Latest != null ? "최신 " + item.Latest : "");
    }

    void SetMessage(Tile tile, string text, Color color)
    {
        tile.Message.Text = text;
        tile.Message.ForeColor = color;
        tile.Message.Visible = text != "";
    }

    void SetButtonsEnabled(bool enabled)
    {
        refresh.Enabled = enabled;
        cli.Action.Enabled = enabled;
        app.Action.Enabled = enabled;
    }

    async Task UpdateAsync(Tile tile)
    {
        if (busy || tile.Item == null || tile.Item.Update == null) return;
        busy = true;
        SetButtonsEnabled(false);
        string verb = tile.Action.Text;
        tile.Action.Text = verb + " 중…";
        AppendLog(tile.Item.Name + " " + verb + " 시작");
        Action<string> report = text =>
        {
            if (IsDisposed) return;
            try { BeginInvoke(new Action(() => SetMessage(tile, text, Theme.Muted))); } catch (InvalidOperationException) { }
        };
        string message;
        Color color;
        try
        {
            var item = tile.Item;
            message = await Task.Run(() => item.Update(report));
            color = Theme.Good;
            AppendLog(item.Name + ": " + message);
        }
        catch (Exception ex)
        {
            message = "실패: " + ex.Message;
            color = Theme.Critical;
            AppendLog(tile.Item.Name + " " + message);
        }
        if (IsDisposed) return;
        tile.Action.Text = verb;
        // 다 끝난 진행 문구가 결과를 덮지 않도록 큐에 쌓인 report 다음에 결과를 놓는다.
        BeginInvoke(new Action(() => SetMessage(tile, message, color)));
        await RefreshAsync(false);
    }

    void OnClosing(object sender, FormClosingEventArgs e)
    {
        if (!busy || e.CloseReason != CloseReason.UserClosing) return;
        var answer = MessageBox.Show(this, "작업 중입니다. 지금 닫으면 설치가 중간에 멈출 수 있습니다. 닫을까요?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
        if (answer != DialogResult.Yes) e.Cancel = true;
    }
}

static class Program
{
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main()
    {
        // .NET Framework 기본값에 TLS 1.2 가 빠져 있을 수 있다.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11;
        if (Environment.OSVersion.Version.Major >= 6) SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new MainForm());
    }
}
