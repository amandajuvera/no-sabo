// Talks to the Sí Sé website.

import Foundation

enum APIError: LocalizedError {
    case notLinked
    case server(String)
    case offline

    var errorDescription: String? {
        switch self {
        case .notLinked: return "Esta Mac ya no está conectada a tu cuenta."
        case .server(let message): return message
        case .offline: return "No hay conexión con Sí Sé. Revisa tu internet."
        }
    }
}

struct LinkStart: Decodable {
    let code: String
    let pollSecret: String
    let verifyUrl: String
    let expiresInSeconds: Int
}

struct LinkPoll: Decodable {
    let status: String // pending | approved | expired
    let token: String?
    let email: String?
}

struct IngestResult: Decodable {
    let inserted: Int
    let analyzed: Int
    let findings: Int
}

enum API {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 300 // analysis of a batch can take a minute or two
        config.timeoutIntervalForResource = 600
        return URLSession(configuration: config)
    }()

    private static func request(_ path: String, method: String = "GET", body: Data? = nil, token: String? = nil) -> URLRequest {
        var req = URLRequest(url: Settings.serverURL.appendingPathComponent(path))
        req.httpMethod = method
        req.httpBody = body
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token = token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return req
    }

    private static func send<T: Decodable>(_ req: URLRequest, as type: T.Type) async throws -> T {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw APIError.offline
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw APIError.notLinked }
        guard (200..<300).contains(status) else {
            let message = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError.server(message ?? "Algo falló en el servidor (\(status)).")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    static func startLink() async throws -> LinkStart {
        let name = Host.current().localizedName ?? "Mac"
        let body = try JSONSerialization.data(withJSONObject: ["deviceName": name])
        return try await send(request("api/device/start", method: "POST", body: body), as: LinkStart.self)
    }

    static func pollLink(code: String, secret: String) async throws -> LinkPoll {
        var comps = URLComponents(url: Settings.serverURL.appendingPathComponent("api/device/poll"), resolvingAgainstBaseURL: false)!
        comps.queryItems = [URLQueryItem(name: "code", value: code), URLQueryItem(name: "secret", value: secret)]
        var req = URLRequest(url: comps.url!)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        return try await send(req, as: LinkPoll.self)
    }

    static func checkLink(token: String) async throws {
        struct Me: Decodable { let email: String }
        let me = try await send(request("api/device/me", token: token), as: Me.self)
        Settings.accountEmail = me.email
    }

    static func ingest(label: String, messages: [OutgoingMessage], token: String) async throws -> IngestResult {
        struct Body: Encodable {
            let partnerLabel: String
            let source = "imessage"
            let messages: [OutgoingMessage]
        }
        let body = try JSONEncoder().encode(Body(partnerLabel: label, messages: messages))
        return try await send(request("api/ingest", method: "POST", body: body, token: token), as: IngestResult.self)
    }
}
