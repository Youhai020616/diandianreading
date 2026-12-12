import { accountHref } from "./account/routes";
import type { Lang } from "./i18n";
import { REPO } from "./siteConfig";

export const PRIVACY_UPDATED_AT = "2026-12-12";
const googleConnections = "https://myaccount.google.com/connections";
const support = `${REPO}/issues`;

interface PrivacyCopy {
  title: string;
  metaTitle: string;
  lede: string;
  sections: Array<{
    title: string;
    paragraphs: string[];
    link?: { label: string; href: string };
  }>;
}

export const PRIVACY_COPY: Record<Lang, PrivacyCopy> = {
  zh: {
    title: "隐私政策",
    metaTitle: "点点读书隐私政策 · 账号登录与本地阅读",
    lede: "使用点点读书在本地阅读无需登录。书籍、划线、笔记和草稿默认保存在你的设备上。登录点点账号不会把这些内容上传到云端。",
    sections: [
      {
        title: "邮箱和 Google 登录",
        paragraphs: [
          "使用邮箱登录时，点点通过邮件服务发送验证码，由 Supabase Auth 或点点账号服务核验。使用 Google 登录时，Google 通过 Supabase Auth 返回 OpenID Connect 身份信息，包括 Google 账号标识、已验证的邮箱，以及可能包含姓名和头像的基本资料。",
          "点点用已验证的邮箱查找或创建读者账号。使用 Google 登录后，点点会将 Google 账号标识和邮箱与读者账号关联，退出后仍保留这项关联，方便你下次登录同一账号。我们仅将 Google 用户数据用于身份验证和账号关联，不出售这些数据，也不用于广告。",
        ],
      },
      {
        title: "登录设备与会话",
        paragraphs: [
          "网页通过 HttpOnly Cookie 保持登录。桌面端只在你选择保持登录且系统支持安全加密时，才会在本机保存登录凭据。网页和桌面端的登录相互独立，每次最长有效 7 天。",
          "为方便你识别设备，点点会记录登录方式、登录时间和到期时间。如果桌面端提供了操作系统信息，点点也会记录。你可以在当前设备退出，或在个人中心撤销其他设备的登录。撤销登录不会删除设备上的文件。",
        ],
        link: { label: "管理已登录的设备", href: accountHref("devices", "zh") },
      },
      {
        title: "使用联网功能时",
        paragraphs: [
          "只有在你主动使用联网功能时，相关内容才会发往对应服务。在线翻译会将待译文字发给所选服务。使用自带密钥的 AI 伴读时，你配置的模型服务可能收到页面正文、划线、草稿和写作偏好等上下文。",
          "使用官方 AI 时，点点和模型服务会收到你本轮确认发送的文字。点点还会处理所选模型和书豆上限，并保留书豆收支记录供你核对。确认投稿书房后，点点会收到作品图片、署名、来源和许可声明，作品发布后这些信息会公开。",
        ],
      },
      {
        title: "撤销 Google 授权",
        paragraphs: [
          "你可以在 Google 账号的第三方连接中移除点点读书。撤销授权不会自动删除点点账号或结束现有的点点登录。",
        ],
        link: { label: "管理 Google 账号连接", href: googleConnections },
      },
      {
        title: "申请删除账号或数据",
        paragraphs: [
          "如需删除点点账号、解除账号关联、删除相关数据或咨询隐私问题，请先通过项目的 GitHub Issues 向维护者索取私密联系方式。公开留言只需说明希望私下联系，请勿附上邮箱、验证码、登录链接或阅读内容。",
        ],
        link: { label: "前往 GitHub Issues", href: support },
      },
    ],
  },
  en: {
    title: "Privacy policy",
    metaTitle: "Privacy policy · diandianreading accounts and local reading",
    lede: "You can read locally in diandianreading without an account. Books, highlights, notes and drafts stay on your device by default. Signing in doesn’t upload them.",
    sections: [
      {
        title: "Email and Google sign-in",
        paragraphs: [
          "For email sign-in, our email service sends a code that Supabase Auth or our account service verifies. For Google sign-in, Google returns OpenID Connect identity information through Supabase Auth. This includes your Google account ID, verified email address and basic profile information, which may include your name and photo.",
          "We use your verified email to find or create your reader account. When you use Google, we link your Google account ID and email to that account. We keep this link after sign-out so you can return to the same account. We use Google user data only for authentication and account linking. We don’t sell it or use it for advertising.",
        ],
      },
      {
        title: "Devices and sessions",
        paragraphs: [
          "The website uses an HttpOnly cookie to keep you signed in. The desktop app saves sign-in credentials locally only if you choose to stay signed in and your system supports secure encryption. Web and desktop sessions are independent and each lasts up to 7 days.",
          "We record the session type, operating system when available, sign-in time and expiry so you can identify your devices. You can sign out on this device or revoke other sessions in Devices. Revoking a session leaves local files in place.",
        ],
        link: { label: "Manage signed-in devices", href: accountHref("devices", "en") },
      },
      {
        title: "When you use online features",
        paragraphs: [
          "Local content is sent to a service only when you choose to use a connected feature. Online translation sends the text to your chosen provider. If you use your own AI key, the provider you configure may receive context such as page text, highlights, drafts and writing preferences.",
          "For hosted AI, diandianreading and the model provider receive the text you confirm for that turn. We also process your model choice and spending limit and keep a record of bean transactions for your review. When you submit a room, we receive its images, credits, sources and license statement. These become public when the room is published.",
        ],
      },
      {
        title: "Revoking Google access",
        paragraphs: [
          "You can remove diandianreading from your Google Account connections. This won’t automatically delete your reader account or end existing diandianreading sessions.",
        ],
        link: { label: "Manage Google Account connections", href: googleConnections },
      },
      {
        title: "Account and data deletion",
        paragraphs: [
          "To request account deletion, unlink your Google account, delete associated data or ask a privacy question, use GitHub Issues to ask the maintainers for a private contact method. Keep your public message to that request. Never post your email, verification codes, sign-in links or reading material.",
        ],
        link: { label: "Visit GitHub Issues", href: support },
      },
    ],
  },
};
