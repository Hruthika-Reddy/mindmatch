"""Request bodies. FastAPI rejects anything that doesn't fit before our code runs."""
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Tags = Annotated[list[Short], Field(max_length=300)]
Level = Literal["Beginner", "Intermediate", "Advanced"]


def _password(value: str) -> str:
    if len(value) < 6:
        raise ValueError("Password must be at least 6 characters")
    if len(value.encode()) > 72:
        raise ValueError("Password is too long")
    return value


def _avatar(value: str) -> str:
    allowed = ("data:image/png;", "data:image/jpeg;", "data:image/webp;", "data:image/gif;", "https://")
    if value and not value.startswith(allowed):
        raise ValueError("Use a PNG, JPEG, WebP or GIF image")
    return value


Password = Annotated[str, AfterValidator(_password)]
Avatar = Annotated[str, Field(max_length=8_000_000), AfterValidator(_avatar)]
Bio = Annotated[str, Field(max_length=2000)]


class Register(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    password: Password
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)] = ""
    phone: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] = ""
    subjects: Tags = []
    skills_have: Tags = []
    skills_want: Tags = []
    availability: Tags = []
    subjectDetails: Tags = []
    teachSubjectDetails: Tags = []
    learnSubjectDetails: Tags = []
    preparation_level: Level = "Beginner"
    bio: Bio = ""
    avatar: Avatar = ""
    college: Short = ""
    year: Short = ""

    @model_validator(mode="after")
    def need_contact(self):
        if not self.email and not self.phone:
            raise ValueError("Email or phone required")
        if self.email and ("@" not in self.email[1:-1] or " " in self.email):
            raise ValueError("Enter a valid email address")
        return self


class ProfileUpdate(BaseModel):
    """Every field is optional; only the ones sent are changed."""
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)] = None
    bio: Bio = None
    avatar: Avatar = None
    college: Short = None
    year: Short = None
    subjects: Tags = None
    skills_have: Tags = None
    skills_want: Tags = None
    availability: Tags = None
    subjectDetails: Tags = None
    teachSubjectDetails: Tags = None
    learnSubjectDetails: Tags = None
    preparation_level: Level = None
    weekly_goal: Annotated[int, Field(ge=30, le=6000)] = None  # minutes


class Login(BaseModel):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: Annotated[str, Field(max_length=200)]


class ForgotPassword(BaseModel):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]


class ResetPassword(ForgotPassword):
    otp: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10)]
    new_password: Password


class Rating(BaseModel):
    rating: Annotated[int, Field(ge=1, le=5)]
    review: Annotated[str, Field(max_length=2000)] = ""


class Invite(BaseModel):
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class MatchResponse(BaseModel):
    action: Literal["accept", "decline"]


class Transfer(BaseModel):
    to_user_id: str
    amount: Annotated[int, Field(gt=0, le=1_000_000)] = 10
    reason: Short = "Skill exchange"
    skill: Short = ""


class CreditRequest(BaseModel):
    from_user_id: str
    amount: Annotated[int, Field(gt=0, le=1_000_000)] = 10
    skill: Short = ""


class NewMessage(BaseModel):
    content: Annotated[str, Field(max_length=10_000)] = ""
    type: Literal["text", "image", "file"] = "text"
    # Only files uploaded through /api/chat/upload.
    file_url: Annotated[str, Field(pattern=r"^(/api/chat/files/[0-9a-f]{32}\.[a-z0-9]+)?$")] = ""
    file_name: Short = ""

    @model_validator(mode="after")
    def not_empty(self):
        if not self.content.strip() and not self.file_url:
            raise ValueError("Message is empty")
        return self


class NewSession(BaseModel):
    partner_id: str
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    scheduled_at: datetime
    duration: Annotated[int, Field(ge=5, le=600)] = 60
    notes: Annotated[str, Field(max_length=2000)] = ""


class SessionStatus(BaseModel):
    status: Literal["completed", "cancelled"]


class MarkRead(BaseModel):
    notification_id: str | None = None


Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class NewTask(BaseModel):
    title: Title
    due: date | None = None


class TaskUpdate(BaseModel):
    done: bool


class NewRoom(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    topic: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""
    focus: Annotated[int, Field(ge=5, le=120)] = 25
    rest: Annotated[int, Field(ge=1, le=60)] = 5
    private: bool = False


class NewQuestion(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=8, max_length=200)]
    body: Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)] = ""
    skill: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class NewAnswer(BaseModel):
    body: Text


class Report(BaseModel):
    reason: Literal["spam", "harassment", "dating", "fake", "other"]
    details: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


Skill = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
CardText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class NewSwap(BaseModel):
    """Leave one skill empty when only one of you is teaching today."""
    minutes: Annotated[int, Field(ge=5, le=90)]
    i_teach: Skill = ""
    they_teach: Skill = ""
    me_first: bool = True

    @model_validator(mode="after")
    def something_to_teach(self):
        if not self.i_teach and not self.they_teach:
            raise ValueError("Say what at least one of you will teach")
        return self


class NewCard(BaseModel):
    front: CardText
    back: CardText


class NewLesson(BaseModel):
    skill: Skill = ""
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    swap_id: Annotated[str, StringConstraints(max_length=40)] = ""
