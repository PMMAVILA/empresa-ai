import { Resend } from "resend";

// Reemplaza al mailer nativo de Supabase para los dos flujos de
// verificación por email de la plataforma (alta de cuenta e
// invitación de usuario): las plantillas del dashboard de Supabase
// ("Confirm signup", "Invite user") no le pasan token_hash/type a
// /auth/confirm por defecto — corregirlas exige plan Pro, no
// disponible en este proyecto (bug real, ver README). Pedido
// explícito del usuario: dejar de depender de Supabase para esto del
// todo, no solo para invitaciones.
//
// "onboarding@resend.dev" es el remitente de prueba que Resend
// habilita sin verificar dominio propio — sirve para arrancar ya, se
// cambia por un dominio propio verificado más adelante sin tocar el
// resto del código (solo esta constante).
const FROM = "Empresa AI <onboarding@resend.dev>";

async function sendActionEmail(email: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("Falta configurar RESEND_API_KEY.");
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({ from: FROM, to: email, subject, html });

  if (error) {
    throw new Error(error.message);
  }
}

function actionButton(link: string, label: string) {
  return `
    <p style="margin: 24px 0;">
      <a href="${link}" style="background:#ffb020; color:#2a1400; padding:12px 20px; border-radius:8px; text-decoration:none; font-weight:bold;">
        ${label}
      </a>
    </p>
    <p style="color:#888; font-size:12px;">Si el botón no funciona, copiá y pegá este link en tu navegador:<br>${link}</p>
  `;
}

export async function sendInviteEmail(email: string, inviteLink: string) {
  await sendActionEmail(
    email,
    "Te invitaron a Empresa AI",
    `<div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Te invitaron a Empresa AI</h2>
      <p>Un control maestro de la plataforma te sumó como usuario. Hacé clic en el botón para poner tu contraseña y entrar.</p>
      ${actionButton(inviteLink, "Aceptar la invitación")}
    </div>`
  );
}

export async function sendSignupConfirmationEmail(email: string, confirmLink: string) {
  await sendActionEmail(
    email,
    "Confirmá tu cuenta en Empresa AI",
    `<div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>Confirmá tu cuenta en Empresa AI</h2>
      <p>Hacé clic en el botón para activar tu cuenta y poder iniciar sesión.</p>
      ${actionButton(confirmLink, "Confirmar mi cuenta")}
    </div>`
  );
}
