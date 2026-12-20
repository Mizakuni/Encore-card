package id.cardarena;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;

public final class Main {
    private static final Path ROOT = Paths.get(".").toAbsolutePath().normalize();
    private static final Path WEB = ROOT.resolve("web");
    private static final Path DATA = ROOT.resolve("data");
    private static final Path STORE = DATA.resolve("store.json");
    private static final int PBKDF2_ITERATIONS = 210_000;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Object LOCK = new Object();
    private static final Map<String, Map<String, Object>> ACCOUNTS = new LinkedHashMap<>();
    private static final Map<String, Map<String, Object>> SESSIONS = new LinkedHashMap<>();
    private static final List<Map<String, Object>> CATALOG = new ArrayList<>();
    private static final Map<String, Map<String, Object>> ROOMS = new LinkedHashMap<>();
    private static final List<String> MATCH_QUEUE = new ArrayList<>();
    private static final Set<String> IMAGE_EXT = Set.of("png", "jpg", "jpeg", "webp", "svg");
    private static final Set<String> AUDIO_EXT = Set.of("mp3", "ogg", "m4a", "wav", "flac");
    private static final String COOKIE = "ENCORE_SESSION";

    private Main() {}

    public static void main(String[] args) throws Exception {
        int port = 8080;
        String envPort = System.getenv("PORT");
        if (envPort != null && !envPort.isBlank()) port = Integer.parseInt(envPort);
        if (args.length > 0) port = Integer.parseInt(args[0]);
        Files.createDirectories(DATA);
        loadCatalog();
        synchronized (LOCK) { loadStore(); seedAdmin(); purgeSessions(); saveStore(); }

        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        server.setExecutor(Executors.newFixedThreadPool(16));
        server.createContext("/api/", Main::handleApi);
        server.createContext("/", Main::handleStatic);
        server.start();
        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(1)));
        System.out.println("========================================");
        System.out.println(" ENCORE — Music Card Arena BETA 0.0.4");
        System.out.println(" Open: http://localhost:" + port);
        System.out.println(" Cards: " + CATALOG.size() + " | Java: " + System.getProperty("java.version"));
        System.out.println(" Admin username: Mizakuni");
        System.out.println(" Data: " + STORE);
        System.out.println("========================================");
    }

    private static void loadCatalog() throws IOException {
        Object parsed = Json.parse(Files.readString(WEB.resolve("catalog.json"), StandardCharsets.UTF_8));
        if (!(parsed instanceof List<?> values)) throw new IOException("web/catalog.json harus berisi array kartu.");
        for (Object value : values) {
            if (value instanceof Map<?, ?> raw) {
                Map<String, Object> card = castMap(raw);
                CATALOG.add(card);
            }
        }
        if (CATALOG.isEmpty()) throw new IOException("Katalog kartu kosong.");
    }

    private static void loadStore() {
        ACCOUNTS.clear(); SESSIONS.clear();
        if (!Files.isRegularFile(STORE)) return;
        try {
            Map<String, Object> saved = Json.parseObject(Files.readString(STORE, StandardCharsets.UTF_8));
            Object accountObject = saved.get("accounts");
            if (accountObject instanceof Map<?, ?> accounts) {
                for (Map.Entry<?, ?> e : accounts.entrySet()) if (e.getValue() instanceof Map<?, ?> value) ACCOUNTS.put(String.valueOf(e.getKey()), castMap(value));
            }
            Object sessionObject = saved.get("sessions");
            if (sessionObject instanceof Map<?, ?> sessions) {
                for (Map.Entry<?, ?> e : sessions.entrySet()) if (e.getValue() instanceof Map<?, ?> value) SESSIONS.put(String.valueOf(e.getKey()), castMap(value));
            }
        } catch (Exception ex) {
            System.err.println("Peringatan: store.json tidak dapat dibaca: " + ex.getMessage());
            System.err.println("File lama dipertahankan. Server akan berjalan dengan store kosong sampai diperbaiki.");
        }
    }

    private static void seedAdmin() {
        String key = "mizakuni";
        Map<String, Object> admin = ACCOUNTS.get(key);
        if (admin == null) {
            String envPassword = System.getenv("ENCORE_ADMIN_PASSWORD");
            String salt = envPassword == null || envPassword.isBlank() ? "a4c17e916b2f45a9d3c8f07a6612beef" : randomHex(16);
            String hash = envPassword == null || envPassword.isBlank()
                    ? "da33e8f4f302ff5916ba7d0517091fb11f9439c6b42d2e53377415a735c8b4c1"
                    : passwordHash(envPassword.toCharArray(), salt);
            admin = new LinkedHashMap<>();
            admin.put("username", "Mizakuni"); admin.put("salt", salt); admin.put("passwordHash", hash);
            admin.put("role", "admin"); admin.put("coins", 99999); admin.put("collection", new ArrayList<>(starterCards()));
            admin.put("deck", new ArrayList<>(starterCards())); admin.put("createdAt", System.currentTimeMillis());
            ACCOUNTS.put(key, admin);
        } else {
            admin.put("role", "admin");
        }
    }

    private static List<String> starterCards() {
        return List.of("jpop-suzuka-d", "kpop-wonhee-d", "jpop-ado-d", "kpop-sana-d", "jpop-lilas-ikuta-d");
    }

    private static void saveStore() {
        try {
            Map<String, Object> root = new LinkedHashMap<>();
            root.put("formatVersion", 1); root.put("accounts", ACCOUNTS); root.put("sessions", SESSIONS);
            Path temp = STORE.resolveSibling("store.json.tmp");
            Files.writeString(temp, Json.stringify(root), StandardCharsets.UTF_8);
            try { Files.move(temp, STORE, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE); }
            catch (IOException ignored) { Files.move(temp, STORE, java.nio.file.StandardCopyOption.REPLACE_EXISTING); }
        } catch (IOException ex) { System.err.println("Gagal menyimpan data: " + ex.getMessage()); }
    }

    private static void handleApi(HttpExchange ex) throws IOException {
        String path = ex.getRequestURI().getPath();
        String method = ex.getRequestMethod();
        try {
            if ("GET".equals(method)) {
                switch (path) {
                    case "/api/health" -> sendJson(ex, 200, map("ok", true, "service", "ENCORE", "cards", CATALOG.size()));
                    case "/api/me" -> sendJson(ex, 200, map("ok", true, "user", publicUser(sessionAccount(ex))));
                    case "/api/catalog" -> sendJson(ex, 200, map("ok", true, "cards", resolvedCatalog()));
                    case "/api/music" -> sendJson(ex, 200, map("ok", true, "tracks", listMusic()));
                    case "/api/match/status" -> matchStatus(ex);
                    case "/api/admin/summary" -> {
                        Map<String, Object> user = sessionAccount(ex);
                        if (!isAdmin(user)) { sendJson(ex, 403, map("ok", false, "error", "Admin access required.")); return; }
                        sendJson(ex, 200, adminSummary());
                    }
                    default -> sendJson(ex, 404, map("ok", false, "error", "Endpoint tidak ditemukan."));
                }
                return;
            }
            if (!"POST".equals(method)) { sendJson(ex, 405, map("ok", false, "error", "Metode tidak didukung.")); return; }
            switch (path) {
                case "/api/register" -> register(ex);
                case "/api/login" -> login(ex);
                case "/api/logout" -> logout(ex);
                case "/api/deck" -> saveDeck(ex);
                case "/api/profile" -> updateProfile(ex);
                case "/api/battle/reward" -> battleReward(ex);
                case "/api/match/search" -> searchMatch(ex);
                case "/api/match/cancel" -> cancelMatch(ex);
                case "/api/match/room" -> createRoom(ex);
                case "/api/match/join" -> joinRoom(ex);
                case "/api/match/ready" -> readyRoom(ex);
                case "/api/match/stake" -> stakeRoom(ex);
                case "/api/match/chat" -> roomChat(ex);
                case "/api/gacha" -> gacha(ex);
                case "/api/admin/upload" -> uploadAsset(ex);
                case "/api/admin/password" -> changeAdminPassword(ex);
                case "/api/admin/coins" -> adjustPlayerCoins(ex);
                case "/api/admin/cards" -> adjustPlayerCards(ex);
                default -> sendJson(ex, 404, map("ok", false, "error", "Endpoint tidak ditemukan."));
            }
        } catch (IllegalArgumentException ex2) {
            sendJson(ex, 400, map("ok", false, "error", ex2.getMessage()));
        } catch (Exception ex2) {
            ex2.printStackTrace();
            sendJson(ex, 500, map("ok", false, "error", "Server mengalami kesalahan internal."));
        }
    }

    private static void register(HttpExchange ex) throws IOException {
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        String username = cleanUsername(Json.string(body, "username", ""));
        String password = Json.string(body, "password", "");
        if (username.length() < 3 || username.length() > 18) { sendJson(ex, 400, map("ok", false, "error", "Username harus 3–18 karakter.")); return; }
        if (!username.matches("[A-Za-z0-9_]+")) { sendJson(ex, 400, map("ok", false, "error", "Username hanya boleh huruf, angka, dan underscore.")); return; }
        if (password.length() < 8 || password.length() > 128) { sendJson(ex, 400, map("ok", false, "error", "Password minimal 8 karakter.")); return; }
        String key = username.toLowerCase(Locale.ROOT);
        synchronized (LOCK) {
            if (ACCOUNTS.containsKey(key)) { sendJson(ex, 409, map("ok", false, "error", "Username sudah digunakan.")); return; }
            String salt = randomHex(16);
            Map<String, Object> account = new LinkedHashMap<>();
            account.put("username", username); account.put("salt", salt); account.put("passwordHash", passwordHash(password.toCharArray(), salt));
            account.put("role", "player"); account.put("coins", 500); account.put("collection", new ArrayList<>(starterCards()));
            account.put("deck", new ArrayList<>(starterCards())); account.put("createdAt", System.currentTimeMillis());
            ACCOUNTS.put(key, account); String token = createSession(key); saveStore();
            sendSessionJson(ex, token, map("ok", true, "user", publicUser(account), "message", "Akun dibuat. Lima kartu starter sudah diberikan."));
        }
    }

    private static void login(HttpExchange ex) throws IOException {
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        String username = Json.string(body, "username", "").trim();
        String password = Json.string(body, "password", "");
        String key = username.toLowerCase(Locale.ROOT);
        synchronized (LOCK) {
            Map<String, Object> account = ACCOUNTS.get(key);
            if (account == null || !constantEquals(Json.string(account, "passwordHash", ""), passwordHash(password.toCharArray(), Json.string(account, "salt", "")))) {
                sendJson(ex, 401, map("ok", false, "error", "Username atau password salah.")); return;
            }
            String token = createSession(key); saveStore();
            sendSessionJson(ex, token, map("ok", true, "user", publicUser(account)));
        }
    }

    private static void logout(HttpExchange ex) throws IOException {
        String token = cookieValue(ex, COOKIE);
        synchronized (LOCK) {
            if (token != null) SESSIONS.remove(sha256(token));
            saveStore();
        }
        ex.getResponseHeaders().add("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
        sendJson(ex, 200, map("ok", true));
    }

    private static void saveDeck(HttpExchange ex) throws IOException {
        Map<String, Object> account = sessionAccount(ex);
        if (account == null) { sendJson(ex, 401, map("ok", false, "error", "Silakan login kembali.")); return; }
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        Object raw = body.get("deck");
        if (!(raw instanceof List<?> list) || list.size() != 5) { sendJson(ex, 400, map("ok", false, "error", "Deck harus berisi tepat 5 kartu.")); return; }
        List<String> owned = stringList(account.get("collection"));
        List<String> deck = new ArrayList<>();
        for (Object item : list) {
            String id = String.valueOf(item);
            if (!owned.contains(id) || findCard(id) == null || deck.contains(id)) { sendJson(ex, 400, map("ok", false, "error", "Deck hanya boleh berisi 5 kartu unik yang dimiliki.")); return; }
            deck.add(id);
        }
        synchronized (LOCK) { account.put("deck", deck); saveStore(); }
        sendJson(ex, 200, map("ok", true, "user", publicUser(account)));
    }

    private static void updateProfile(HttpExchange ex) throws IOException {
        Map<String,Object> a=sessionAccount(ex); if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}
        Map<String,Object> b=Json.parseObject(readBody(ex.getRequestBody(),256*1024));
        String bio=Json.string(b,"bio",String.valueOf(a.getOrDefault("bio",""))).trim();
        String avatar=Json.string(b,"avatar",String.valueOf(a.getOrDefault("avatar",""))).trim();
        if(bio.length()>180){sendJson(ex,400,map("ok",false,"error","Bio maksimal 180 karakter."));return;}
        if(!avatar.isEmpty() && (!avatar.startsWith("data:image/") || avatar.length()>180000)){sendJson(ex,400,map("ok",false,"error","Foto profil harus berupa gambar dan maksimal sekitar 130 KB."));return;}
        synchronized(LOCK){a.put("bio",bio);a.put("avatar",avatar);saveStore();}
        sendJson(ex,200,map("ok",true,"user",publicUser(a)));
    }

    private static void battleReward(HttpExchange ex) throws IOException {
        Map<String,Object> a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}
        Map<String,Object>b=Json.parseObject(readBody(ex.getRequestBody(),64*1024));String type=Json.string(b,"type","cpu"),outcome=Json.string(b,"outcome","");String id=Json.string(b,"matchId","");
        if(!Set.of("cpu","pvp").contains(type)||!Set.of("win","loss","draw").contains(outcome)||id.length()<8||id.length()>80){sendJson(ex,400,map("ok",false,"error","Data reward tidak valid."));return;}
        synchronized(LOCK){List<String> paid=stringList(a.get("rewardedMatches"));if(paid.contains(id)){sendJson(ex,200,map("ok",true,"duplicate",true,"user",publicUser(a)));return;}
          int reward="draw".equals(outcome)?0:("pvp".equals(type)?("win".equals(outcome)?50:15):("win".equals(outcome)?30:10));
          a.put("encorePoints",number(a.get("encorePoints"),0)+reward);paid.add(id);if(paid.size()>100)paid.remove(0);a.put("rewardedMatches",paid);saveStore();sendJson(ex,200,map("ok",true,"reward",reward,"user",publicUser(a)));}
    }

    private static void searchMatch(HttpExchange ex) throws IOException {
        Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}
        if(stringList(a.get("collection")).size()<10){sendJson(ex,400,map("ok",false,"error","PvP membutuhkan minimal 10 kartu di Storage."));return;}
        synchronized(LOCK){String me=String.valueOf(a.get("username"));MATCH_QUEUE.remove(me);for(String other:new ArrayList<>(MATCH_QUEUE)){Map<String,Object>op=ACCOUNTS.get(other.toLowerCase(Locale.ROOT));if(op!=null&&!other.equals(me)&&stringList(op.get("collection")).size()>=10){MATCH_QUEUE.remove(other);String code=randomHex(3).toUpperCase(Locale.ROOT);Map<String,Object>r=map("code",code,"host",other,"guest",me,"hostReady",false,"guestReady",false,"hostStake","","guestStake","","chat",new ArrayList<>(),"createdAt",System.currentTimeMillis(),"status","stake");ROOMS.put(code,r);sendJson(ex,200,map("ok",true,"matched",true,"room",roomPublic(r,me)));return;}}MATCH_QUEUE.add(me);sendJson(ex,200,map("ok",true,"matched",false,"queued",true));}
    }
    private static void cancelMatch(HttpExchange ex)throws IOException{Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}synchronized(LOCK){MATCH_QUEUE.remove(String.valueOf(a.get("username")));}sendJson(ex,200,map("ok",true));}
    private static void createRoom(HttpExchange ex)throws IOException{Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}if(stringList(a.get("collection")).size()<10){sendJson(ex,400,map("ok",false,"error","PvP membutuhkan minimal 10 kartu di Storage."));return;}synchronized(LOCK){String code;do{code=randomHex(3).toUpperCase(Locale.ROOT);}while(ROOMS.containsKey(code));Map<String,Object>r=map("code",code,"host",a.get("username"),"guest","","hostReady",false,"guestReady",false,"hostStake","","guestStake","","chat",new ArrayList<>(),"createdAt",System.currentTimeMillis(),"status","waiting");ROOMS.put(code,r);sendJson(ex,200,map("ok",true,"room",roomPublic(r,String.valueOf(a.get("username")))));}}
    private static void joinRoom(HttpExchange ex)throws IOException{Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}if(stringList(a.get("collection")).size()<10){sendJson(ex,400,map("ok",false,"error","PvP membutuhkan minimal 10 kartu di Storage."));return;}Map<String,Object>b=Json.parseObject(readBody(ex.getRequestBody(),4096));String code=Json.string(b,"code","").trim().toUpperCase(Locale.ROOT);synchronized(LOCK){Map<String,Object>r=ROOMS.get(code);if(r==null||!String.valueOf(r.get("guest")).isEmpty()){sendJson(ex,404,map("ok",false,"error","Room tidak tersedia."));return;}if(String.valueOf(r.get("host")).equalsIgnoreCase(String.valueOf(a.get("username")))){sendJson(ex,400,map("ok",false,"error","Host tidak dapat bergabung ke room sendiri."));return;}r.put("guest",a.get("username"));r.put("status","stake");sendJson(ex,200,map("ok",true,"room",roomPublic(r,String.valueOf(a.get("username")))));}}
    private static void matchStatus(HttpExchange ex)throws IOException{Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}String me=String.valueOf(a.get("username"));synchronized(LOCK){for(Map<String,Object>r:ROOMS.values())if(me.equalsIgnoreCase(String.valueOf(r.get("host")))||me.equalsIgnoreCase(String.valueOf(r.get("guest")))){sendJson(ex,200,map("ok",true,"room",roomPublic(r,me)));return;}sendJson(ex,200,map("ok",true,"queued",MATCH_QUEUE.contains(me)));}}
    private static void readyRoom(HttpExchange ex)throws IOException{roomAction(ex,"ready");}
    private static void stakeRoom(HttpExchange ex)throws IOException{roomAction(ex,"stake");}
    private static void roomChat(HttpExchange ex)throws IOException{roomAction(ex,"chat");}
    private static void roomAction(HttpExchange ex,String action)throws IOException{Map<String,Object>a=sessionAccount(ex);if(a==null){sendJson(ex,401,map("ok",false,"error","Silakan login."));return;}Map<String,Object>b=Json.parseObject(readBody(ex.getRequestBody(),8192));String code=Json.string(b,"code","").toUpperCase(Locale.ROOT),me=String.valueOf(a.get("username"));synchronized(LOCK){Map<String,Object>r=ROOMS.get(code);if(r==null||(!me.equalsIgnoreCase(String.valueOf(r.get("host")))&&!me.equalsIgnoreCase(String.valueOf(r.get("guest"))))){sendJson(ex,404,map("ok",false,"error","Room tidak ditemukan."));return;}boolean host=me.equalsIgnoreCase(String.valueOf(r.get("host")));if("ready".equals(action)){r.put(host?"hostReady":"guestReady",Boolean.TRUE.equals(b.get("ready")));}else if("stake".equals(action)){String id=Json.string(b,"cardId","");if(!stringList(a.get("collection")).contains(id)||findCard(id)==null){sendJson(ex,400,map("ok",false,"error","Pilih kartu yang dimiliki."));return;}r.put(host?"hostStake":"guestStake",id);}else{String msg=Json.string(b,"message","").trim();if(msg.isEmpty()||msg.length()>240){sendJson(ex,400,map("ok",false,"error","Pesan maksimal 240 karakter."));return;}List<Object>chat=(List<Object>)r.get("chat");chat.add(map("user",me,"message",msg,"at",System.currentTimeMillis()));if(chat.size()>80)chat.remove(0);}if(Boolean.TRUE.equals(r.get("hostReady"))&&Boolean.TRUE.equals(r.get("guestReady"))&&!String.valueOf(r.get("hostStake")).isEmpty()&&!String.valueOf(r.get("guestStake")).isEmpty())r.put("status","ready");saveStore();sendJson(ex,200,map("ok",true,"room",roomPublic(r,me)));}}
    private static Map<String,Object> roomPublic(Map<String,Object>r,String me){return map("code",r.get("code"),"host",r.get("host"),"guest",r.get("guest"),"hostReady",r.get("hostReady"),"guestReady",r.get("guestReady"),"hostStake",r.get("hostStake"),"guestStake",r.get("guestStake"),"chat",r.get("chat"),"status",r.get("status"),"isHost",me.equalsIgnoreCase(String.valueOf(r.get("host"))));}

    private static void gacha(HttpExchange ex) throws IOException {
        Map<String, Object> account = sessionAccount(ex);
        if (account == null) { sendJson(ex, 401, map("ok", false, "error", "Silakan login kembali.")); return; }
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        int count = number(body.get("count"), 1); if (count != 1 && count != 5) { sendJson(ex, 400, map("ok", false, "error", "Pilihan gacha hanya 1x atau 5x.")); return; }
        int cost = count == 1 ? 100 : 450;
        synchronized (LOCK) {
            int coins = number(account.get("coins"), 0);
            if (coins < cost) { sendJson(ex, 409, map("ok", false, "error", "Encore Coins tidak cukup.")); return; }
            coins -= cost; account.put("coins", coins);
            int drawCount = number(account.get("drawCount"), 0);
            List<String> owned = stringList(account.get("collection")); List<Map<String, Object>> drawn = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                drawCount++;
                Map<String, Object> card = pityCard(drawCount); owned.add(String.valueOf(card.get("id"))); drawn.add(card);
            }
            account.put("drawCount", drawCount); account.put("collection", owned); saveStore();
            sendJson(ex, 200, map("ok", true, "user", publicUser(account), "cards", resolveCards(drawn)));
        }
    }

    // Private progression: the UI intentionally does not expose the probability curve.
    private static Map<String, Object> pityCard(int draw) {
        int step = ((draw - 1) % 30) + 1;
        if (step == 30) return randomTier("SR");
        if (step == 20) return randomTier("S");
        if (step == 10) return randomTier("A");
        double sr;
        if (step <= 25) sr = 0.0001 + (0.05 - 0.0001) * Math.pow((step - 1) / 24.0, 1.65);
        else sr = new double[]{0, .75, .83, .90, .95, 1.0}[step - 25];
        double roll = RANDOM.nextDouble();
        if (roll < sr) return randomTier("SR");
        double sRate = step <= 25 ? .025 + .105 * (step - 1) / 24.0 : .16;
        if (roll < sr + sRate) return randomTier("S");
        double aRate = step <= 25 ? .10 + .12 * (step - 1) / 24.0 : .22;
        if (roll < sr + sRate + aRate) return randomTier("A");
        double bRate = .20;
        if (roll < sr + sRate + aRate + bRate) return randomTier("B");
        return randomTier(RANDOM.nextBoolean() ? "C" : "D");
    }

    private static Map<String, Object> randomTier(String tier) {
        List<Map<String, Object>> pool = CATALOG.stream().filter(c -> tier.equals(c.get("tier"))).toList();
        return pool.get(RANDOM.nextInt(pool.size()));
    }

    private static void uploadAsset(HttpExchange ex) throws IOException {
        Map<String, Object> account = sessionAccount(ex);
        if (!isAdmin(account)) { sendJson(ex, 403, map("ok", false, "error", "Admin access required.")); return; }
        Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
        String id = query.getOrDefault("id", ""); String kind = query.getOrDefault("kind", "");
        Map<String, Object> card = findCard(id);
        if (card == null) { sendJson(ex, 404, map("ok", false, "error", "Kartu tidak ditemukan.")); return; }
        String filename = ex.getRequestHeaders().getFirst("X-File-Name");
        if (filename == null || !filename.contains(".")) { sendJson(ex, 400, map("ok", false, "error", "Nama file tidak valid.")); return; }
        String extension = filename.substring(filename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        boolean image = "image".equals(kind) && IMAGE_EXT.contains(extension) && !"svg".equals(extension);
        boolean audio = "music".equals(kind) && AUDIO_EXT.contains(extension);
        if (!image && !audio) { sendJson(ex, 400, map("ok", false, "error", "Format file tidak didukung.")); return; }
        byte[] bytes = readBytes(ex.getRequestBody(), 32 * 1024 * 1024);
        if (bytes.length == 0) { sendJson(ex, 400, map("ok", false, "error", "File kosong.")); return; }
        String category = String.valueOf(card.get("category")); String tier = String.valueOf(card.get("tier"));
        Path base = WEB.resolve("assets").resolve(image ? "cards" : "music").resolve(category).resolve(tier).normalize();
        Path target = base.resolve(id + "." + extension).normalize();
        if (!target.startsWith(base)) { sendJson(ex, 400, map("ok", false, "error", "Path file tidak valid.")); return; }
        Files.createDirectories(base);
        // Remove previous variants of the same asset to avoid ambiguity.
        Set<String> replaceable = image ? Set.of("png", "jpg", "jpeg", "webp") : AUDIO_EXT;
        for (String ext : replaceable) Files.deleteIfExists(base.resolve(id + "." + ext));
        Files.write(target, bytes);
        sendJson(ex, 200, map("ok", true, "message", image ? "Artwork berhasil diperbarui." : "Lagu kartu berhasil diperbarui.", "url", "/assets/" + (image ? "cards" : "music") + "/" + category + "/" + tier + "/" + id + "." + extension));
    }

    private static void changeAdminPassword(HttpExchange ex) throws IOException {
        Map<String, Object> account = sessionAccount(ex);
        if (!isAdmin(account)) { sendJson(ex, 403, map("ok", false, "error", "Admin access required.")); return; }
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        String password = Json.string(body, "newPassword", "");
        if (password.length() < 10 || password.length() > 128) { sendJson(ex, 400, map("ok", false, "error", "Password admin baru minimal 10 karakter.")); return; }
        synchronized (LOCK) {
            String salt = randomHex(16); account.put("salt", salt); account.put("passwordHash", passwordHash(password.toCharArray(), salt)); saveStore();
        }
        sendJson(ex, 200, map("ok", true, "message", "Password admin berhasil diganti."));
    }


    private static void adjustPlayerCoins(HttpExchange ex) throws IOException {
        Map<String, Object> admin = sessionAccount(ex);
        if (!isAdmin(admin)) {
            sendJson(ex, 403, map("ok", false, "error", "Admin access required."));
            return;
        }

        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        String username = cleanUsername(Json.string(body, "username", ""));
        String action = Json.string(body, "action", "").trim().toLowerCase(Locale.ROOT);
        Object rawAmount = body.get("amount");
        if (username.isBlank()) {
            sendJson(ex, 400, map("ok", false, "error", "Pilih player terlebih dahulu."));
            return;
        }
        if (!"add".equals(action) && !"revoke".equals(action)) {
            sendJson(ex, 400, map("ok", false, "error", "Aksi hanya boleh Add atau Revoke."));
            return;
        }
        if (!(rawAmount instanceof Number amountNumber)) {
            sendJson(ex, 400, map("ok", false, "error", "Jumlah Encore Coins harus berupa angka."));
            return;
        }
        double amountValue = amountNumber.doubleValue();
        if (!Double.isFinite(amountValue) || amountValue != Math.rint(amountValue)
                || amountValue < 1 || amountValue > 1_000_000_000L) {
            sendJson(ex, 400, map("ok", false, "error", "Jumlah harus bilangan bulat antara 1 dan 1.000.000.000."));
            return;
        }
        long amount = (long) amountValue;
        String key = username.toLowerCase(Locale.ROOT);

        synchronized (LOCK) {
            Map<String, Object> target = ACCOUNTS.get(key);
            if (target == null) {
                sendJson(ex, 404, map("ok", false, "error", "Player tidak ditemukan."));
                return;
            }
            if (isAdmin(target)) {
                sendJson(ex, 400, map("ok", false, "error", "Saldo akun administrator tidak dapat diubah melalui menu ini."));
                return;
            }

            long current = number(target.get("coins"), 0);
            long updated;
            if ("add".equals(action)) {
                updated = current + amount;
                if (updated > 2_000_000_000L) {
                    sendJson(ex, 400, map("ok", false, "error", "Saldo maksimal player adalah 2.000.000.000 Encore Coins."));
                    return;
                }
            } else {
                if (amount > current) {
                    sendJson(ex, 409, map("ok", false, "error", "Saldo player tidak mencukupi untuk dikurangi sebanyak itu."));
                    return;
                }
                updated = current - amount;
            }

            target.put("coins", (int) updated);
            saveStore();
            Map<String, Object> player = map(
                    "username", target.get("username"),
                    "role", target.get("role"),
                    "coins", updated
            );
            String verb = "add".equals(action) ? "ditambahkan ke" : "ditarik dari";
            sendJson(ex, 200, map(
                    "ok", true,
                    "message", String.format(Locale.ROOT, "%,d Encore Coins berhasil %s %s. Saldo sekarang: %,d.",
                            amount, verb, target.get("username"), updated),
                    "player", player
            ));
        }
    }

    private static void adjustPlayerCards(HttpExchange ex) throws IOException {
        Map<String, Object> admin = sessionAccount(ex);
        if (!isAdmin(admin)) { sendJson(ex, 403, map("ok", false, "error", "Admin access required.")); return; }
        Map<String, Object> body = Json.parseObject(readBody(ex.getRequestBody(), 64 * 1024));
        String username = cleanUsername(Json.string(body, "username", ""));
        String id = Json.string(body, "cardId", "").trim();
        String action = Json.string(body, "action", "add").trim().toLowerCase(Locale.ROOT);
        int amount = number(body.get("amount"), 0);
        if (amount < 1 || amount > 10000) { sendJson(ex, 400, map("ok", false, "error", "Jumlah kartu harus 1–10.000.")); return; }
        if (!"add".equals(action) && !"revoke".equals(action)) { sendJson(ex, 400, map("ok", false, "error", "Aksi hanya Add atau Revoke.")); return; }
        if (findCard(id) == null) { sendJson(ex, 404, map("ok", false, "error", "Kartu tidak ditemukan.")); return; }
        synchronized (LOCK) {
            Map<String, Object> target = ACCOUNTS.get(username.toLowerCase(Locale.ROOT));
            if (target == null || isAdmin(target)) { sendJson(ex, 404, map("ok", false, "error", "Player tidak ditemukan atau tidak dapat diubah.")); return; }
            List<String> collection = stringList(target.get("collection"));
            long ownedCount = collection.stream().filter(id::equals).count();
            if ("revoke".equals(action) && ownedCount < amount) { sendJson(ex, 409, map("ok", false, "error", "Player hanya memiliki " + ownedCount + " salinan kartu ini.")); return; }
            if ("add".equals(action)) for (int i=0;i<amount;i++) collection.add(id);
            else for (int i=0;i<amount;i++) collection.remove(id);
            target.put("collection", collection);
            List<String> deck = stringList(target.get("deck"));
            while (deck.contains(id) && !collection.contains(id)) deck.remove(id);
            target.put("deck", deck); saveStore();
            sendJson(ex, 200, map("ok", true, "message", amount + " kartu " + ("add".equals(action) ? "ditambahkan ke " : "ditarik dari ") + target.get("username") + ".", "player", map("username", target.get("username"), "cards", collection.size())));
        }
    }

    private static Map<String, Object> adminSummary() throws IOException {
        List<Map<String, Object>> players = new ArrayList<>();
        synchronized (LOCK) {
            for (Map<String, Object> a : ACCOUNTS.values()) players.add(map("username", a.get("username"), "role", a.get("role"), "cards", stringList(a.get("collection")).size(), "coins", number(a.get("coins"), 0), "createdAt", a.get("createdAt")));
        }
        players.sort(Comparator.comparing(p -> String.valueOf(p.get("username")), String.CASE_INSENSITIVE_ORDER));
        return map("ok", true, "players", players, "playerCount", players.size(), "cardCount", CATALOG.size(), "musicCount", listMusic().size());
    }

    private static void handleStatic(HttpExchange ex) throws IOException {
        if (!"GET".equals(ex.getRequestMethod()) && !"HEAD".equals(ex.getRequestMethod())) { sendText(ex, 405, "Method Not Allowed", "text/plain; charset=utf-8"); return; }
        String requested = ex.getRequestURI().getPath();
        if (requested == null || requested.equals("/")) requested = "/index.html";
        if (requested.equals("/admin") || requested.equals("/admin/")) requested = "/admin.html";
        if (requested.startsWith("/admin")) {
            if (!isAdmin(sessionAccount(ex))) { sendText(ex, 404, "Not found", "text/plain; charset=utf-8"); return; }
        }
        Path file = WEB.resolve(requested.substring(1)).normalize();
        if (!file.startsWith(WEB) || !Files.isRegularFile(file)) { sendText(ex, 404, "File tidak ditemukan.", "text/plain; charset=utf-8"); return; }
        String type = contentType(file.getFileName().toString());
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        ex.getResponseHeaders().set("Referrer-Policy", "same-origin");
        ex.getResponseHeaders().set("Content-Type", type);
        long size = Files.size(file);
        if ("HEAD".equals(ex.getRequestMethod())) { ex.sendResponseHeaders(200, -1); return; }
        ex.sendResponseHeaders(200, size);
        try (OutputStream out = ex.getResponseBody(); InputStream in = Files.newInputStream(file)) { in.transferTo(out); }
    }

    private static List<Map<String, Object>> resolvedCatalog() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> original : CATALOG) {
            Map<String, Object> card = new LinkedHashMap<>(original);
            card.put("image", findAssetUrl(original, true));
            card.put("song", findAssetUrl(original, false));
            result.add(card);
        }
        return result;
    }

    private static List<Map<String, Object>> resolveCards(List<Map<String, Object>> input) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> card : input) {
            Map<String, Object> copy = new LinkedHashMap<>(card); copy.put("image", findAssetUrl(card, true)); copy.put("song", findAssetUrl(card, false)); out.add(copy);
        }
        return out;
    }

    private static String findAssetUrl(Map<String, Object> card, boolean image) {
        String category = String.valueOf(card.get("category")); String tier = String.valueOf(card.get("tier")); String id = String.valueOf(card.get("id"));
        Path folder = WEB.resolve("assets").resolve(image ? "cards" : "music").resolve(category).resolve(tier);
        List<String> extensions = image ? List.of("png", "webp", "jpg", "jpeg", "svg") : List.of("mp3", "ogg", "m4a", "wav", "flac");
        for (String ext : extensions) {
            Path path = folder.resolve(id + "." + ext);
            if (Files.isRegularFile(path)) return "/assets/" + (image ? "cards" : "music") + "/" + category + "/" + tier + "/" + id + "." + ext;
        }
        return image ? String.valueOf(card.get("image")) : null;
    }

    private static List<Map<String, Object>> listMusic() throws IOException {
        Path root = WEB.resolve("assets/music"); List<Map<String, Object>> tracks = new ArrayList<>();
        if (!Files.isDirectory(root)) return tracks;
        try (var stream = Files.walk(root)) {
            stream.filter(Files::isRegularFile).filter(p -> AUDIO_EXT.contains(extension(p.getFileName().toString()))).forEach(p -> {
                String rel = WEB.relativize(p).toString().replace('\\', '/');
                String[] bits = rel.split("/");
                tracks.add(map("url", "/" + rel, "name", p.getFileName().toString(), "category", bits.length > 3 ? bits[2] : "Unknown", "tier", bits.length > 4 ? bits[3] : "Unknown"));
            });
        }
        tracks.sort(Comparator.comparing(t -> String.valueOf(t.get("name")), String.CASE_INSENSITIVE_ORDER));
        return tracks;
    }

    private static Map<String, Object> randomCard() {
        // Tier distribution: SR 2%, S 6%, A 13%, B 20%, C 27%, D 32%.
        double roll = RANDOM.nextDouble(); String tier = roll < .02 ? "SR" : roll < .08 ? "S" : roll < .21 ? "A" : roll < .41 ? "B" : roll < .68 ? "C" : "D";
        List<Map<String, Object>> pool = CATALOG.stream().filter(c -> tier.equals(c.get("tier"))).toList();
        return pool.get(RANDOM.nextInt(pool.size()));
    }

    private static Map<String, Object> findCard(String id) { for (Map<String, Object> c : CATALOG) if (id.equals(c.get("id"))) return c; return null; }

    private static Map<String, Object> publicUser(Map<String, Object> account) {
        if (account == null) return null;
        return map("username", account.get("username"), "role", account.get("role"), "isAdmin", isAdmin(account), "coins", account.get("coins"),
                "collection", stringList(account.get("collection")), "deck", stringList(account.get("deck")), "drawCount", number(account.get("drawCount"), 0), "encorePoints", number(account.get("encorePoints"),0), "bio", account.getOrDefault("bio", ""), "avatar", account.getOrDefault("avatar", ""), "createdAt", account.get("createdAt"));
    }

    private static Map<String, Object> sessionAccount(HttpExchange ex) {
        String token = cookieValue(ex, COOKIE); if (token == null) return null;
        synchronized (LOCK) {
            String hash = sha256(token); Map<String, Object> session = SESSIONS.get(hash);
            if (session == null) return null;
            long expiry = longNumber(session.get("expires"));
            if (expiry < System.currentTimeMillis()) { SESSIONS.remove(hash); saveStore(); return null; }
            return ACCOUNTS.get(String.valueOf(session.get("username")));
        }
    }

    private static String createSession(String usernameKey) {
        byte[] bytes = new byte[32]; RANDOM.nextBytes(bytes); String token = bytesToHex(bytes);
        SESSIONS.put(sha256(token), map("username", usernameKey, "expires", System.currentTimeMillis() + 30L * 24 * 60 * 60 * 1000));
        return token;
    }

    private static void purgeSessions() { long now = System.currentTimeMillis(); SESSIONS.entrySet().removeIf(e -> longNumber(e.getValue().get("expires")) < now); }
    private static void sendSessionJson(HttpExchange ex, String token, Object body) throws IOException {
        ex.getResponseHeaders().add("Set-Cookie", COOKIE + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000");
        sendJson(ex, 200, body);
    }
    private static String cookieValue(HttpExchange ex, String name) {
        String header = ex.getRequestHeaders().getFirst("Cookie"); if (header == null) return null;
        for (String pair : header.split(";")) { String[] kv = pair.trim().split("=", 2); if (kv.length == 2 && name.equals(kv[0])) return kv[1]; }
        return null;
    }
    private static boolean isAdmin(Map<String, Object> user) { return user != null && "admin".equals(user.get("role")); }
    private static String cleanUsername(String s) { return s == null ? "" : s.replaceAll("[\\p{Cntrl}]", "").trim(); }
    private static List<String> stringList(Object value) { List<String> out = new ArrayList<>(); if (value instanceof List<?> l) for (Object v : l) out.add(String.valueOf(v)); return out; }
    private static Map<String, Object> castMap(Map<?, ?> raw) { Map<String, Object> out = new LinkedHashMap<>(); for (Map.Entry<?, ?> e : raw.entrySet()) out.put(String.valueOf(e.getKey()), e.getValue()); return out; }
    private static int number(Object o, int fallback) { return o instanceof Number n ? n.intValue() : fallback; }
    private static long longNumber(Object o) { return o instanceof Number n ? n.longValue() : 0L; }

    private static String passwordHash(char[] password, String saltHex) {
        try {
            byte[] salt = hexToBytes(saltHex); PBEKeySpec spec = new PBEKeySpec(password, salt, PBKDF2_ITERATIONS, 256);
            byte[] hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); spec.clearPassword();
            java.util.Arrays.fill(password, '\0'); return bytesToHex(hash);
        } catch (Exception ex) { throw new IllegalStateException("Password hashing gagal.", ex); }
    }
    private static String randomHex(int bytes) { byte[] raw = new byte[bytes]; RANDOM.nextBytes(raw); return bytesToHex(raw); }
    private static byte[] hexToBytes(String hex) { byte[] out = new byte[hex.length()/2]; for(int i=0;i<out.length;i++) out[i]=(byte)Integer.parseInt(hex.substring(i*2,i*2+2),16); return out; }
    private static String bytesToHex(byte[] raw) { StringBuilder b = new StringBuilder(); for(byte v:raw)b.append(String.format("%02x",v)); return b.toString(); }
    private static String sha256(String value) { try { return bytesToHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); } catch(Exception e) { throw new IllegalStateException(e); } }
    private static boolean constantEquals(String a, String b) { return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }
    private static String extension(String name) { int dot = name.lastIndexOf('.'); return dot < 0 ? "" : name.substring(dot+1).toLowerCase(Locale.ROOT); }

    private static String readBody(InputStream in, int max) throws IOException { return new String(readBytes(in, max), StandardCharsets.UTF_8); }
    private static byte[] readBytes(InputStream in, int max) throws IOException { byte[] bytes = in.readNBytes(max + 1); if (bytes.length > max) throw new IllegalArgumentException("Ukuran file melebihi batas."); return bytes; }
    private static Map<String, String> parseQuery(String query) {
        Map<String, String> result = new LinkedHashMap<>(); if (query == null || query.isBlank()) return result;
        for (String part : query.split("&")) { String[] p = part.split("=", 2); String k = URLDecoder.decode(p[0], StandardCharsets.UTF_8); String v = p.length > 1 ? URLDecoder.decode(p[1], StandardCharsets.UTF_8) : ""; result.put(k, v); }
        return result;
    }
    private static Map<String, Object> map(Object... values) { Map<String, Object> m = new LinkedHashMap<>(); for (int i=0;i+1<values.length;i+=2)m.put(String.valueOf(values[i]),values[i+1]); return m; }
    private static void sendJson(HttpExchange ex, int status, Object value) throws IOException { sendText(ex, status, Json.stringify(value), "application/json; charset=utf-8"); }
    private static void sendText(HttpExchange ex, int status, String body, String type) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8); ex.getResponseHeaders().set("Content-Type",type); ex.getResponseHeaders().set("Cache-Control","no-store");
        ex.getResponseHeaders().set("X-Content-Type-Options","nosniff"); ex.sendResponseHeaders(status,bytes.length); try(OutputStream out=ex.getResponseBody()){out.write(bytes);}
    }
    private static String contentType(String name) {
        String s=name.toLowerCase(Locale.ROOT);
        if(s.endsWith(".html"))return "text/html; charset=utf-8"; if(s.endsWith(".css"))return "text/css; charset=utf-8"; if(s.endsWith(".js"))return "application/javascript; charset=utf-8";
        if(s.endsWith(".json"))return "application/json; charset=utf-8"; if(s.endsWith(".svg"))return "image/svg+xml"; if(s.endsWith(".png"))return "image/png";
        if(s.endsWith(".jpg")||s.endsWith(".jpeg"))return "image/jpeg"; if(s.endsWith(".webp"))return "image/webp"; if(s.endsWith(".mp3"))return "audio/mpeg";
        if(s.endsWith(".ogg"))return "audio/ogg"; if(s.endsWith(".m4a"))return "audio/mp4"; if(s.endsWith(".wav"))return "audio/wav"; if(s.endsWith(".flac"))return "audio/flac";
        return "application/octet-stream";
    }

    private static final class Json {
        static Object parse(String s) { return new Parser(s).parse(); }
        static Map<String,Object> parseObject(String s) { Object v=parse(s); if(!(v instanceof Map<?,?> m))throw new IllegalArgumentException("JSON object expected."); return castMap(m); }
        static String string(Map<String,Object> m,String key,String fallback){Object v=m.get(key);return v==null?fallback:String.valueOf(v);}
        static String stringify(Object v){StringBuilder b=new StringBuilder();write(v,b);return b.toString();}
        private static void write(Object v,StringBuilder b){
            if(v==null){b.append("null");return;} if(v instanceof String s){quote(s,b);return;} if(v instanceof Number||v instanceof Boolean){b.append(v);return;}
            if(v instanceof Map<?,?> m){b.append('{');boolean first=true;for(var e:m.entrySet()){if(!first)b.append(',');first=false;quote(String.valueOf(e.getKey()),b);b.append(':');write(e.getValue(),b);}b.append('}');return;}
            if(v instanceof Iterable<?> it){b.append('[');boolean first=true;for(Object x:it){if(!first)b.append(',');first=false;write(x,b);}b.append(']');return;} quote(String.valueOf(v),b);
        }
        private static void quote(String s,StringBuilder b){b.append('"');for(char c:s.toCharArray())switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");default->{if(c<32)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}b.append('"');}
        private static final class Parser {
            final String s;int i=0;Parser(String s){this.s=s==null?"":s;}
            Object parse(){ws();Object v=value();ws();if(i!=s.length())throw err();return v;}
            Object value(){ws();if(i>=s.length())throw err();char c=s.charAt(i);if(c=='{')return object();if(c=='[')return array();if(c=='"')return string();if(s.startsWith("true",i)){i+=4;return true;}if(s.startsWith("false",i)){i+=5;return false;}if(s.startsWith("null",i)){i+=4;return null;}return number();}
            Map<String,Object> object(){i++;ws();Map<String,Object> m=new LinkedHashMap<>();if(take('}'))return m;while(true){ws();String k=string();ws();need(':');m.put(k,value());ws();if(take('}'))return m;need(',');}}
            List<Object> array(){i++;ws();List<Object> a=new ArrayList<>();if(take(']'))return a;while(true){a.add(value());ws();if(take(']'))return a;need(',');}}
            String string(){need('"');StringBuilder b=new StringBuilder();while(i<s.length()){char c=s.charAt(i++);if(c=='"')return b.toString();if(c=='\\'){if(i>=s.length())throw err();char e=s.charAt(i++);switch(e){case '"','\\','/'->b.append(e);case 'b'->b.append('\b');case 'f'->b.append('\f');case 'n'->b.append('\n');case 'r'->b.append('\r');case 't'->b.append('\t');case 'u'->{if(i+4>s.length())throw err();b.append((char)Integer.parseInt(s.substring(i,i+4),16));i+=4;}default->throw err();}}else b.append(c);}throw err();}
            Number number(){int st=i;if(take('-')){}while(i<s.length()&&Character.isDigit(s.charAt(i)))i++;if(take('.'))while(i<s.length()&&Character.isDigit(s.charAt(i)))i++;if(i<s.length()&&(s.charAt(i)=='e'||s.charAt(i)=='E')){i++;if(i<s.length()&&(s.charAt(i)=='+'||s.charAt(i)=='-'))i++;while(i<s.length()&&Character.isDigit(s.charAt(i)))i++;}if(st==i)throw err();try{return Double.parseDouble(s.substring(st,i));}catch(Exception e){throw err();}}
            boolean take(char c){if(i<s.length()&&s.charAt(i)==c){i++;return true;}return false;}void need(char c){ws();if(!take(c))throw err();}void ws(){while(i<s.length()&&Character.isWhitespace(s.charAt(i)))i++;}IllegalArgumentException err(){return new IllegalArgumentException("JSON tidak valid di posisi "+i);}
        }
    }
}
