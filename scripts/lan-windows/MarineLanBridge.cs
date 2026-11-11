// C# 3 / .NET Framework 3.5: Windows 7 x86 and x64, without Node or installation.
// Local HTTP control only. UDP is receive-only; no device commands are sent.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace Marine360.Lan
{
    public sealed class Config
    {
        public string sourceIp = "", mode = "unicast", group = "", interfaceIp = "0.0.0.0";
        public int port = 10110;
        public bool requireChecksum = true;
    }
    public sealed class Sender
    {
        public string ip;
        public int port;
        public long packets, lastAt;
    }
    public sealed class Stats
    {
        public long packets, bytes, filtered, sentences, invalidChecksums, fixes, unsupported;
        public object lastPacketAt = null, lastFixAt = null, lastNmeaAt = null;
        public string lastLine = "", format = "", lastPacketPreview = "";
        public List<Sender> senders = new List<Sender>();
    }
    sealed class Batch
    {
        public long id, receivedAt;
        public string sessionId, sourceIp;
        public int sourcePort;
        public List<string> lines;
    }
    sealed class Request
    {
        public string method, path, origin, clientId, lastEventId;
        public Dictionary<string, string> headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public string body;
    }

    public sealed class Program
    {
        const string BridgeId = "marine360-udp-v1";
        static readonly object Gate = new object();
        static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        static readonly Regex NmeaStart = new Regex(@"[$!][A-Z0-9]{5},", RegexOptions.Compiled);
        static readonly Regex Tag = new Regex(@"\\[^\\\r\n]{0,512}\\", RegexOptions.Compiled);
        static readonly HashSet<string> Origins = new HashSet<string>(StringComparer.Ordinal);
        static readonly Semaphore Clients = new Semaphore(32, 32);
        static readonly Dictionary<string, string> Tails = new Dictionary<string, string>();
        static readonly List<Batch> History = new List<Batch>();
        static UdpClient udp;
        static TcpListener listener;
        static Config config;
        static Stats stats = new Stats();
        static string owner, sessionId, lastError;
        static long sequence, orphanSince;
        static int subscribers;
        static volatile bool running = true;

        static long Now() { return (long)(DateTime.UtcNow - Epoch).TotalMilliseconds; }
        static string Json(object value) { return new JavaScriptSerializer().Serialize(value); }
        static Dictionary<string, object> Obj(params object[] pairs)
        {
            Dictionary<string, object> value = new Dictionary<string, object>();
            for (int i = 0; i < pairs.Length; i += 2) value.Add((string)pairs[i], pairs[i + 1]);
            return value;
        }
        static List<object> Interfaces()
        {
            List<object> values = new List<object>();
            foreach (NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (nic.OperationalStatus != OperationalStatus.Up) continue;
                foreach (UnicastIPAddressInformation ip in nic.GetIPProperties().UnicastAddresses)
                    if (ip.Address.AddressFamily == AddressFamily.InterNetwork)
                        values.Add(Obj("name", nic.Name, "address", ip.Address.ToString(), "netmask", ip.IPv4Mask == null ? "0.0.0.0" : ip.IPv4Mask.ToString(), "internal", IPAddress.IsLoopback(ip.Address)));
            }
            return values;
        }
        static string Snapshot(string clientId)
        {
            lock (Gate) return Json(Obj("bridge", BridgeId, "runtime", ".NET Framework / Windows LAN", "active", udp != null,
                "owned", owner != null && owner == clientId, "sessionId", sessionId, "config", config,
                "interfaces", Interfaces(), "error", lastError, "stats", stats));
        }
        static bool Ipv4(string text)
        {
            if (text == null) return false;
            string[] parts = text.Split('.');
            if (parts.Length != 4) return false;
            foreach (string part in parts)
            {
                int octet;
                if (!Regex.IsMatch(part, @"^(0|[1-9]\d{0,2})$") || !int.TryParse(part, out octet) || octet > 255) return false;
            }
            return true;
        }
        static string StringValue(Dictionary<string, object> value, string key, string fallback)
        {
            if (!value.ContainsKey(key)) return fallback;
            if (value[key] == null && fallback == null) return null;
            string result = value[key] as string;
            if (result == null) throw new Exception("Invalid " + key);
            return result;
        }
        static Config ReadConfig(Dictionary<string, object> input)
        {
            if (input == null) throw new Exception("Missing LAN configuration.");
            Config next = new Config();
            next.sourceIp = StringValue(input, "sourceIp", ""); next.mode = StringValue(input, "mode", "unicast");
            next.group = StringValue(input, "group", ""); next.interfaceIp = StringValue(input, "interfaceIp", "0.0.0.0");
            if (input.ContainsKey("port"))
            {
                if (!(input["port"] is int)) throw new Exception("UDP port must be an integer.");
                next.port = (int)input["port"];
            }
            if (input.ContainsKey("requireChecksum"))
            {
                if (!(input["requireChecksum"] is bool)) throw new Exception("Invalid checksum setting.");
                next.requireChecksum = (bool)input["requireChecksum"];
            }
            if (next.sourceIp != "" && (!Ipv4(next.sourceIp) || next.sourceIp == "0.0.0.0" || int.Parse(next.sourceIp.Split('.')[0]) >= 224))
                throw new Exception("Use the actual JRC IPv4 address, or leave it empty for passive discovery. 0.0.0.0 is not a device IP.");
            if (next.port < 1 || next.port > 65535) throw new Exception("UDP port must be 1..65535.");
            if (next.mode != "unicast" && next.mode != "multicast") throw new Exception("Invalid receive mode.");
            if (!Ipv4(next.interfaceIp)) throw new Exception("Invalid local interface IPv4 address.");
            if (next.mode == "multicast" && (!Ipv4(next.group) || int.Parse(next.group.Split('.')[0]) < 224 || int.Parse(next.group.Split('.')[0]) > 239))
                throw new Exception("Enter the actual JRC multicast group (224.0.0.0..239.255.255.255).");
            if (next.interfaceIp != "0.0.0.0")
            {
                bool found = false;
                foreach (Dictionary<string, object> ip in Interfaces()) if ((string)ip["address"] == next.interfaceIp) found = true;
                if (!found) throw new Exception("Selected Ethernet IP is not available. Refresh interfaces.");
            }
            return next;
        }
        static void ValidClient(string clientId)
        {
            if (clientId == null || !Regex.IsMatch(clientId, @"^[a-zA-Z0-9-]{16,80}$")) throw new Exception("Invalid session client ID.");
        }
        static void StopLocked()
        {
            UdpClient previous = udp; udp = null; owner = null;
            if (previous != null) previous.Close();
        }
        static void Start(Config next, string clientId)
        {
            ValidClient(clientId);
            lock (Gate)
            {
                if (owner != null && owner != clientId) throw new Exception("LAN is owned by another tab. Disconnect it there first.");
                if (udp != null && Json(next) == Json(config)) return;
                StopLocked();
                UdpClient opened = new UdpClient(AddressFamily.InterNetwork);
                try
                {
                    opened.Client.ExclusiveAddressUse = next.mode != "multicast";
                    opened.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, next.mode == "multicast");
                    opened.Client.Bind(new IPEndPoint(next.mode == "multicast" ? IPAddress.Any : IPAddress.Parse(next.interfaceIp), next.port));
                    if (next.mode == "multicast")
                    {
                        MulticastOption membership = next.interfaceIp == "0.0.0.0" ? new MulticastOption(IPAddress.Parse(next.group)) : new MulticastOption(IPAddress.Parse(next.group), IPAddress.Parse(next.interfaceIp));
                        opened.Client.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.AddMembership, membership);
                    }
                    opened.Client.ReceiveBufferSize = 1024 * 1024;
                    config = next; owner = clientId; sessionId = Guid.NewGuid().ToString(); lastError = null;
                    stats = new Stats(); History.Clear(); Tails.Clear(); orphanSince = Now(); udp = opened;
                    Thread receiver = new Thread(delegate() { Receive(opened); }); receiver.IsBackground = true; receiver.Start();
                }
                catch (SocketException error)
                {
                    opened.Close(); lastError = SocketMessage(error); throw new Exception(lastError);
                }
                catch { opened.Close(); throw; }
            }
        }
        static string SocketMessage(SocketException error)
        {
            if (error.SocketErrorCode == SocketError.AddressAlreadyInUse) return "UDP port is in use. Close the other receiver or match a different PORT No. in the device.";
            if (error.SocketErrorCode == SocketError.AddressNotAvailable) return "Selected Ethernet IP is unavailable. Refresh interfaces.";
            if (error.SocketErrorCode == SocketError.AccessDenied) return "Windows denied UDP reception. Check the narrow firewall rule for this program, port and device IP.";
            return error.Message;
        }
        static bool ValidCoordinate(string raw, string hemisphere, bool latitude)
        {
            double value;
            if (raw == "" || !double.TryParse(raw, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out value) || double.IsInfinity(value) || double.IsNaN(value)) return false;
            if (latitude ? hemisphere != "N" && hemisphere != "S" : hemisphere != "E" && hemisphere != "W") return false;
            double degrees = Math.Floor(value / 100), minutes = value - degrees * 100;
            return value >= 0 && minutes >= 0 && minutes < 60 && degrees + minutes / 60 <= (latitude ? 90 : 180);
        }
        static bool ValidFix(string line)
        {
            string[] f = line.Substring(1).Split('*')[0].Split(','); string kind = f[0].Substring(f[0].Length - 3);
            if (kind == "RMC" && f.Length >= 7) return f[2] == "A" && (f.Length < 13 || f[12] != "N") && ValidCoordinate(f[3], f[4], true) && ValidCoordinate(f[5], f[6], false);
            if (kind == "GGA" && f.Length >= 7)
            {
                int quality;
                return int.TryParse(f[6], out quality) && quality > 0 && ValidCoordinate(f[2], f[3], true) && ValidCoordinate(f[4], f[5], false);
            }
            return kind == "GLL" && f.Length >= 7 && f[6] == "A" && (f.Length < 8 || f[7] != "N") && ValidCoordinate(f[1], f[2], true) && ValidCoordinate(f[3], f[4], false);
        }
        static List<string> Decode(byte[] bytes, string sender)
        {
            string text = Encoding.ASCII.GetString(bytes), tail;
            bool framed = text.StartsWith("UdPbC\0", StringComparison.Ordinal);
            if (text.StartsWith("RaUdP\0", StringComparison.Ordinal) || text.StartsWith("RrUdP\0", StringComparison.Ordinal) || text.StartsWith("NkPgN\0", StringComparison.Ordinal))
            { stats.unsupported++; stats.format = text.Substring(0, 5); return new List<string>(); }
            if (framed) text = text.Substring(6);
            text = Tag.Replace(text, "");
            if (Tails.TryGetValue(sender, out tail)) { text = tail + text; Tails.Remove(sender); }
            MatchCollection starts = NmeaStart.Matches(text); List<string> lines = new List<string>();
            stats.format = framed ? "IEC 61162-450 / UdPbC" : "NMEA / UDP";
            if (starts.Count == 0) stats.unsupported++;
            for (int i = 0; i < starts.Count && i < 256; i++)
            {
                string segment = text.Substring(starts[i].Index, (i + 1 < starts.Count ? starts[i + 1].Index : text.Length) - starts[i].Index);
                int end = segment.IndexOfAny(new char[] { '\r', '\n', '\0' }); string candidate = (end < 0 ? segment : segment.Substring(0, end)).Trim();
                if (candidate.Length > 4096) continue;
                int star = candidate.IndexOf('*');
                if (star >= 0 && candidate.Length >= star + 3)
                {
                    int expected; int sum = 0;
                    for (int c = 1; c < star; c++) sum ^= candidate[c];
                    if (!int.TryParse(candidate.Substring(star + 1, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out expected) || sum != expected) { stats.invalidChecksums++; continue; }
                    lines.Add(candidate.Substring(0, star + 3));
                }
                else if (!config.requireChecksum && star < 0 && end >= 0) lines.Add(candidate);
                else if (end < 0 && i == starts.Count - 1)
                {
                    if (Tails.Count >= 32) Tails.Clear();
                    Tails[sender] = candidate;
                }
                else stats.invalidChecksums++;
            }
            return lines;
        }
        static void Receive(UdpClient active)
        {
            while (running)
            {
                try
                {
                    IPEndPoint remote = new IPEndPoint(IPAddress.Any, 0); byte[] bytes = active.Receive(ref remote);
                    lock (Gate)
                    {
                        if (udp != active) return;
                        long now = Now(); string ip = remote.Address.ToString();
                        stats.packets++; stats.bytes += bytes.Length; stats.lastPacketAt = now;
                        Sender sender = stats.senders.Find(delegate(Sender item) { return item.ip == ip; });
                        if (sender == null) { sender = new Sender(); sender.ip = ip; sender.port = remote.Port; stats.senders.Add(sender); if (stats.senders.Count > 16) stats.senders.RemoveAt(0); }
                        sender.packets++; sender.lastAt = now;
                        if (config.sourceIp != "" && config.sourceIp != ip) { stats.filtered++; continue; }
                        stats.lastPacketPreview = BitConverter.ToString(bytes, 0, Math.Min(128, bytes.Length)).Replace("-", "").ToLowerInvariant();
                        List<string> lines = Decode(bytes, ip + ":" + remote.Port);
                        stats.sentences += lines.Count;
                        if (lines.Count == 0) continue;
                        stats.lastNmeaAt = now; stats.lastLine = lines[lines.Count - 1];
                        foreach (string line in lines) if (ValidFix(line)) { stats.fixes++; stats.lastFixAt = now; }
                        Batch batch = new Batch(); batch.id = ++sequence; batch.sessionId = sessionId; batch.sourceIp = ip; batch.sourcePort = remote.Port; batch.receivedAt = now; batch.lines = lines;
                        History.Add(batch); if (History.Count > 128) History.RemoveAt(0);
                    }
                }
                catch (ObjectDisposedException) { return; }
                catch (SocketException error)
                {
                    lock (Gate) { if (udp != active) return; lastError = SocketMessage(error); StopLocked(); } return;
                }
                catch (Exception error)
                {
                    lock (Gate) { if (udp != active) return; lastError = error.Message; StopLocked(); } return;
                }
            }
        }
        static Request ReadRequest(NetworkStream stream)
        {
            MemoryStream bytes = new MemoryStream(); int suffix = 0;
            byte[] end = Encoding.ASCII.GetBytes("\r\n\r\n");
            while (suffix < 4)
            {
                int value = stream.ReadByte(); if (value < 0) throw new IOException("Incomplete headers.");
                bytes.WriteByte((byte)value); if (bytes.Length > 16384) throw new Exception("Headers too large.");
                suffix = value == end[suffix] ? suffix + 1 : value == 13 ? 1 : 0;
            }
            string[] lines = Encoding.ASCII.GetString(bytes.ToArray()).Split(new string[] { "\r\n" }, StringSplitOptions.None);
            string[] first = lines[0].Split(' ');
            if (first.Length != 3 || !first[1].StartsWith("/", StringComparison.Ordinal) || first[1].StartsWith("//", StringComparison.Ordinal)) throw new Exception("Invalid HTTP request.");
            Request request = new Request(); request.method = first[0];
            Uri url = new Uri("http://127.0.0.1" + first[1]); request.path = url.AbsolutePath;
            foreach (string line in lines)
            {
                int colon = line.IndexOf(':'); if (colon <= 0) continue;
                string key = line.Substring(0, colon).Trim(); if (request.headers.ContainsKey(key)) throw new Exception("Duplicate HTTP header.");
                request.headers[key] = line.Substring(colon + 1).Trim();
            }
            string host;
            if (!request.headers.TryGetValue("Host", out host) || !Regex.IsMatch(host, @"^(127\.0\.0\.1|localhost)(:[0-9]{1,5})?$", RegexOptions.IgnoreCase)) throw new UnauthorizedAccessException("Local bridge only.");
            request.headers.TryGetValue("Origin", out request.origin);
            if (request.origin != null && !Origins.Contains(request.origin)) throw new UnauthorizedAccessException("Origin not allowed.");
            request.headers.TryGetValue("Last-Event-ID", out request.lastEventId);
            foreach (string part in url.Query.TrimStart('?').Split('&'))
            {
                int equals = part.IndexOf('='); if (equals >= 0 && part.Substring(0, equals) == "clientId") request.clientId = Uri.UnescapeDataString(part.Substring(equals + 1));
            }
            string contentLength; int length = 0;
            if (request.headers.ContainsKey("Transfer-Encoding")) throw new Exception("Chunked requests are not supported.");
            if (request.headers.TryGetValue("Content-Length", out contentLength) && (!int.TryParse(contentLength, out length) || length < 0 || length > 4096)) throw new Exception("Body must be at most 4096 bytes.");
            byte[] body = new byte[length]; int offset = 0;
            while (offset < length) { int received = stream.Read(body, offset, length - offset); if (received <= 0) throw new IOException("Incomplete body."); offset += received; }
            request.body = Encoding.UTF8.GetString(body); return request;
        }
        static string Cors(string origin)
        {
            if (origin == null) return "";
            return "Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-Marine-Bridge, Last-Event-ID\r\nAccess-Control-Allow-Private-Network: true\r\n";
        }
        static void Write(NetworkStream stream, string value)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(value); stream.Write(bytes, 0, bytes.Length); stream.Flush();
        }
        static void Respond(NetworkStream stream, int code, object data, string origin)
        {
            byte[] body = Encoding.UTF8.GetBytes(code == 204 ? "" : data is string ? (string)data : Json(data));
            string reason = code == 200 ? "OK" : code == 204 ? "No Content" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : code == 409 ? "Conflict" : "Bad Request";
            Write(stream, "HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + body.Length + "\r\n" + Cors(origin) + "\r\n");
            stream.Write(body, 0, body.Length);
        }
        static void Stream(NetworkStream stream, Request request)
        {
            lock (Gate)
            {
                if (request.clientId == null || request.clientId != owner || udp == null) { Respond(stream, 409, Obj("error", "No LAN session for this tab."), request.origin); return; }
                subscribers++;
            }
            try
            {
                Write(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-cache, no-transform\r\nConnection: close\r\nX-Accel-Buffering: no\r\n" + Cors(request.origin) + "\r\n");
                long after; if (!long.TryParse(request.lastEventId, out after)) after = 0;
                while (running)
                {
                    bool active; List<string> events = new List<string>();
                    lock (Gate)
                    {
                        active = udp != null && owner == request.clientId;
                        events.Add("event: status\ndata: " + Snapshot(request.clientId) + "\n\n");
                        if (active) foreach (Batch batch in History)
                            if (batch.id > after && batch.sessionId == sessionId && Now() - batch.receivedAt <= 5000)
                            { events.Add("id: " + batch.id + "\nevent: nmea\ndata: " + Json(batch) + "\n\n"); after = batch.id; }
                    }
                    foreach (string value in events) Write(stream, value);
                    if (!active) return;
                    Thread.Sleep(1000);
                }
            }
            finally { lock (Gate) { subscribers--; if (subscribers == 0) orphanSince = Now(); } }
        }
        static void Handle(object state)
        {
            TcpClient client = (TcpClient)state; NetworkStream stream = null; Request request = null;
            try
            {
                client.ReceiveTimeout = 5000; client.SendTimeout = 5000; client.NoDelay = true;
                stream = client.GetStream(); request = ReadRequest(stream);
                if (request.method == "OPTIONS") { Respond(stream, 204, null, request.origin); return; }
                if (request.method == "GET" && request.path == "/health") { Respond(stream, 200, Snapshot(request.clientId), request.origin); return; }
                if (request.method == "GET" && request.path == "/stream") { Stream(stream, request); return; }
                if (request.method != "POST" || (request.path != "/start" && request.path != "/stop")) { Respond(stream, 404, Obj("error", "Not found"), request.origin); return; }
                string marker, content;
                if (!request.headers.TryGetValue("X-Marine-Bridge", out marker) || marker != "1" || !request.headers.TryGetValue("Content-Type", out content) || !content.StartsWith("application/json", StringComparison.OrdinalIgnoreCase)) throw new UnauthorizedAccessException("Bridge control requires JSON and X-Marine-Bridge.");
                JavaScriptSerializer serializer = new JavaScriptSerializer(); serializer.RecursionLimit = 12;
                Dictionary<string, object> data = serializer.DeserializeObject(request.body) as Dictionary<string, object>;
                if (data == null) throw new Exception("Invalid JSON object.");
                string id = StringValue(data, "clientId", null); ValidClient(id);
                if (request.path == "/start")
                {
                    object input; data.TryGetValue("config", out input); Start(ReadConfig(input as Dictionary<string, object>), id);
                }
                else lock (Gate)
                {
                    if (owner != null && owner != id) throw new Exception("This LAN session belongs to another tab.");
                    string expected = StringValue(data, "sessionId", null);
                    if (expected == null || expected == sessionId) StopLocked();
                }
                Respond(stream, 200, Snapshot(id), request.origin);
            }
            catch (Exception error)
            {
                try { if (stream != null) Respond(stream, error is UnauthorizedAccessException ? 403 : 400, Obj("error", error.Message), request == null ? null : request.origin); }
                catch { }
            }
            finally { client.Close(); Clients.Release(); }
        }
        static int Check(int port)
        {
            try
            {
                WebRequest request = WebRequest.Create("http://127.0.0.1:" + port + "/health"); request.Proxy = null; request.Timeout = 3000;
                using (WebResponse response = request.GetResponse()) using (StreamReader reader = new StreamReader(response.GetResponseStream()))
                {
                    Dictionary<string, object> value = new JavaScriptSerializer().DeserializeObject(reader.ReadToEnd()) as Dictionary<string, object>;
                    if (value == null || !value.ContainsKey("bridge") || (string)value["bridge"] != BridgeId) throw new Exception("Different service on this port.");
                    Console.WriteLine("MARINE360 LAN service is ready on 127.0.0.1:" + port);
                    Console.WriteLine("UDP active: " + value["active"]);
                    foreach (object item in (object[])value["interfaces"])
                    { Dictionary<string, object> nic = (Dictionary<string, object>)item; Console.WriteLine(nic["name"] + "  " + nic["address"] + "  mask " + nic["netmask"]); }
                }
                return 0;
            }
            catch (Exception error) { Console.WriteLine("LAN service is not ready: " + error.Message); return 1; }
        }
        public static int Main(string[] args)
        {
            int port = 8092; bool check = false;
            Origins.Add("http://127.0.0.1:8080"); Origins.Add("http://localhost:8080"); Origins.Add("http://[::1]:8080");
            try
            {
                for (int i = 0; i < args.Length; i++)
                {
                    if (args[i] == "--port" && i + 1 < args.Length) port = int.Parse(args[++i], CultureInfo.InvariantCulture);
                    else if (args[i] == "--check") check = true;
                    else if (args[i] == "--allow-origin" && i + 1 < args.Length)
                    {
                        Uri origin = new Uri(args[++i]);
                        if ((origin.Scheme != "https" && origin.Scheme != "http") || origin.UserInfo != "" || origin.AbsolutePath != "/" || origin.Query != "" || origin.Fragment != "") throw new Exception("Pass only an http/https origin.");
                        Origins.Add(origin.GetLeftPart(UriPartial.Authority));
                    }
                    else throw new Exception("Unknown or incomplete option: " + args[i]);
                }
                if (port < 1 || port > 65535) throw new Exception("HTTP port must be 1..65535.");
                if (check) return Check(port);
                listener = new TcpListener(IPAddress.Loopback, port); listener.Start(32);
                Console.WriteLine("MARINE360 LAN bridge ready: http://127.0.0.1:" + port);
                Console.WriteLine("Keep this window open. In MARINE360 select Sensors & connections > LAN.");
                Console.WriteLine("UDP is receive-only and opens after Connect LAN. Press Ctrl+C to stop.");
                Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e) { e.Cancel = true; running = false; listener.Stop(); lock (Gate) StopLocked(); };
                Thread cleanup = new Thread(delegate()
                {
                    while (running) { Thread.Sleep(1000); lock (Gate) if (udp != null && subscribers == 0 && Now() - orphanSince >= 15000) StopLocked(); }
                }); cleanup.IsBackground = true; cleanup.Start();
                while (running)
                {
                    TcpClient client;
                    try { client = listener.AcceptTcpClient(); } catch (SocketException) { if (!running) break; throw; }
                    if (!Clients.WaitOne(0, false)) { client.Close(); continue; }
                    ThreadPool.QueueUserWorkItem(Handle, client);
                }
                return 0;
            }
            catch (SocketException error) { Console.WriteLine("LAN startup failed: " + SocketMessage(error)); return 1; }
            catch (Exception error) { Console.WriteLine("LAN startup failed: " + error.Message); return 1; }
            finally { running = false; if (listener != null) listener.Stop(); lock (Gate) StopLocked(); }
        }
    }
}
