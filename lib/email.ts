import { google } from "googleapis";

export const EMAIL_SENDER_NAME = "Food Balance 🍏 Доставка здорового харчування";

/**
 * Encodes arbitrary UTF-8 header text (including Cyrillic and emoji) into RFC 2047
 * base64 encoded-words bounded to <=75 chars per token on valid codepoint boundaries.
 */
export function encodeMimeHeaderUtf8(text: string): string {
  const maxChunkBytes = 42;
  const words: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const char of text) {
    const charBytes = Buffer.byteLength(char, "utf8");
    if (currentBytes + charBytes > maxChunkBytes && current) {
      words.push(`=?utf-8?B?${Buffer.from(current, "utf8").toString("base64")}?=`);
      current = char;
      currentBytes = charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current) {
    words.push(`=?utf-8?B?${Buffer.from(current, "utf8").toString("base64")}?=`);
  }

  return words.join(" ");
}

export async function sendEmail(to: string, subject: string, html: string) {
  const user = process.env.SMTP_EMAIL;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN;

  if (!user || !clientId || !clientSecret || !refreshToken) {
    console.error(
      "Email environment variables (SMTP_EMAIL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN) are not fully configured."
    );
    return { ok: false };
  }

  try {
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      "https://developers.google.com/oauthplayground" // redirect URL is typically this for playground-generated tokens
    );

    oauth2Client.setCredentials({
      refresh_token: refreshToken,
    });

    const gmail = google.gmail({ version: "v1", auth: oauth2Client });

    const safeRecipient = String(to).replace(/[\r\n]+/g, "").trim();

    // Construct the MIME message with RFC 2047 UTF-8 encoded From display name and Subject
    const messageParts = [
      `From: ${encodeMimeHeaderUtf8(EMAIL_SENDER_NAME)} <${user}>`,
      `To: ${safeRecipient}`,
      `Subject: ${encodeMimeHeaderUtf8(subject)}`,
      "Content-Type: text/html; charset=utf-8",
      "MIME-Version: 1.0",
      "",
      html,
    ];
    const message = messageParts.join("\r\n");

    // The Gmail API requires base64url encoding
    const encodedMessage = Buffer.from(message)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const res = await gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: encodedMessage,
      },
    });

    console.log("Email sent via Gmail API: %s", res.data.id);
    return { ok: true, id: res.data.id };
  } catch (error) {
    console.error("Failed to send email via Gmail API:", error);
    return { ok: false, error };
  }
}
