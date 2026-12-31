import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The server this build belongs to. It comes with the build, never from the folder shared with the app.
struct MailboxServer {
  let address: URL
  let publicKey: String

  /// `info`: Info.plist of the widget, written by plugins/mailbox-widget.js. nil: no server, so nothing is ever asked.
  init?(info: [String: Any]) {
    guard let text = info["MailboxServer"] as? String, let publicKey = info["MailboxPublicKey"] as? String, !publicKey.isEmpty,
      let address = URL(string: (text.hasSuffix("/") ? String(text.dropLast()) : text) + "/rest/v1/rpc/mailbox_look"), address.host != nil
    else { return nil }
    let scheme = address.scheme?.lowercased()
    // Only a build for tests has this exception. The build for people cannot be made with it.
    guard scheme == "https" || (scheme == "http" && info["NSAppTransportSecurity"] != nil) else { return nil }
    self.address = address
    self.publicKey = publicKey
  }

  /// The key is in the body: addresses end up in the logs of servers.
  func request(_ key: String) -> URLRequest {
    var request = URLRequest(url: address)
    request.httpMethod = "POST"
    request.setValue(publicKey, forHTTPHeaderField: "apikey")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    request.httpBody = try? JSONSerialization.data(withJSONObject: ["p_key": key])
    return request
  }
}

/// One question. It keeps nothing, follows no redirection and reads no long answer.
final class MailboxCall: NSObject, URLSessionDataDelegate {
  private var status = 0
  private var body = Data()
  private let done: (MailboxReply) -> Void

  private init(_ done: @escaping (MailboxReply) -> Void) { self.done = done }

  static func ask(_ request: URLRequest, patience: TimeInterval = 15, done: @escaping (MailboxReply) -> Void) {
    let how = URLSessionConfiguration.ephemeral
    how.timeoutIntervalForRequest = patience
    how.timeoutIntervalForResource = patience
    how.requestCachePolicy = .reloadIgnoringLocalCacheData
    how.urlCache = nil
    how.httpCookieStorage = nil
    how.httpShouldSetCookies = false
    how.httpCookieAcceptPolicy = .never
    #if !canImport(FoundationNetworking)
    how.waitsForConnectivity = false
    // The person asked the phone to save data: then nothing is sent, and the look counts as one without a connection.
    how.allowsConstrainedNetworkAccess = false
    #endif
    // The session holds on to its delegate until the question is finished.
    let session = URLSession(configuration: how, delegate: MailboxCall(done), delegateQueue: nil)
    session.dataTask(with: request).resume()
    session.finishTasksAndInvalidate()
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) { completionHandler(nil) }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    status = (response as? HTTPURLResponse)?.statusCode ?? 0
    completionHandler(response.expectedContentLength > Int64(MailboxReply.longest) ? .cancel : .allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    body.append(data)
    if body.count > MailboxReply.longest { dataTask.cancel() }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    done(error == nil ? MailboxReply(status: status, body: body) : .nothing)
  }
}
