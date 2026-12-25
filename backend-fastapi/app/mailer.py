"""Send password-reset codes."""
import logging
import smtplib
from email.message import EmailMessage

from .config import settings

log = logging.getLogger("mindmatch")


def send_reset_code(user: dict, otp: str) -> None:
    if settings.is_dev:
        print(f"PASSWORD RESET OTP for {user.get('email') or user.get('phone')}: {otp}", flush=True)
    if not user.get("email"):
        log.error("Reset code not sent: account has only a phone number and SMS is not set up")
        return
    if not settings.smtp_host:
        if not settings.is_dev:
            log.error("Reset code not sent: SMTP_HOST is not configured")
        return

    mail = EmailMessage()
    mail["Subject"] = "Your MindMatch password reset code"
    mail["From"] = settings.smtp_from or settings.smtp_user
    mail["To"] = user["email"]
    mail.set_content(f"Your code is {otp}. It expires in 15 minutes.\n\n"
                     "If you didn't ask for this, you can ignore this email.")
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(mail)
    except (OSError, smtplib.SMTPException):
        log.exception("Could not send reset email")
