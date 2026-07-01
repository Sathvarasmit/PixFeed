from fastapi import FastAPI, HTTPException, File, UploadFile, Form, Depends
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.schemas import PostCreate, PostResponse
from app.db import Post, User, get_user_db, create_db_and_tables, get_async_session
from sqlalchemy.ext.asyncio import AsyncSession
from contextlib import asynccontextmanager
from sqlalchemy import select
from app.image import imagekit
from fastapi_users import FastAPIUsers, models
from fastapi_users.authentication import CookieTransport, JWTStrategy, AuthenticationBackend
from fastapi_users.manager import BaseUserManager, UUIDIDMixin
import uuid
from pydantic import BaseModel, EmailStr

SECRET_KEY = "SUPER_SECRET_SECRET_KEY_CHANGE_THIS_LATER"

cookie_transport = CookieTransport(cookie_max_age=3600)

def get_jwt_strategy() -> JWTStrategy:
    return JWTStrategy(secret=SECRET_KEY, lifetime_seconds=3600)

auth_backend = AuthenticationBackend(
    name="jwt",
    transport=cookie_transport,
    get_strategy=get_jwt_strategy,
)


class UserManager(UUIDIDMixin, BaseUserManager[User, uuid.UUID]):
    reset_password_token_secret = SECRET_KEY
    verification_token_secret = SECRET_KEY

async def get_user_manager(user_db=Depends(get_user_db)):
    yield UserManager(user_db)

# Initialize the main FastAPI-Users helper
fastapi_users = FastAPIUsers[User, uuid.UUID](get_user_manager, [auth_backend])

# This is our magical security checkpoint gate!
current_active_user = fastapi_users.current_user(active=True)


@asynccontextmanager
async def lifespan(app:FastAPI):
    await create_db_and_tables()
    yield

app = FastAPI(lifespan=lifespan)

# 🌟 NEW: Schemas needed by FastAPI-Users to auto-generate docs
# 🌟 FIXED: FastAPI-Users schemas use CreateUpdateDictModel now!
class UserRead(BaseModel):
    id: uuid.UUID
    email: str
    is_active: bool
    is_superuser: bool
    is_verified: bool

    class Config:
        from_attributes = True  # This tells Pydantic to read data cleanly from SQLAlchemy database rows!

class UserCreate(BaseModel):
    email: str
    password: str

    def create_update_dict(self):
        return self.model_dump()

# 🌟 NEW: Include the auto-generated routes into your API docs out of thin air!
app.include_router(fastapi_users.get_auth_router(auth_backend), prefix="/auth/jwt", tags=["auth"])
app.include_router(fastapi_users.get_register_router(UserRead, UserCreate), prefix="/auth", tags=["auth"])

# text_posts = {
#     1: {"title": "New Post", "content": "This is a cool test post"},
#     2: {"title": "Python Tips", "content": "Python is great for backend development"},
#     3: {"title": "FastAPI Guide", "content": "FastAPI is fast and easy to use"},
#     4: {"title": "Pydantic Basics", "content": "Pydantic helps validate data in Python"},
#     5: {"title": "SQLAlchemy Intro", "content": "SQLAlchemy is a powerful ORM for Python"},
#     6: {"title": "JWT Authentication", "content": "JWT tokens are used for secure authentication"},
#     7: {"title": "REST API Design", "content": "Good API design makes development easier"},
#     8: {"title": "Database Relations", "content": "One to many and many to many relationships"},
#     9: {"title": "Docker Basics", "content": "Docker helps containerize your applications"},
#     10: {"title": "Git Workflow", "content": "Git branching keeps your codebase clean"},
# }










# @app.get("/posts")
# def posts(limit: int):
#     if limit:
#         return list(text_posts.values())[:limit]
#     return text_posts


# @app.get("/posts/{id}")
# def get_post(id:int):
#     if id not in text_posts:
#         raise HTTPException(status_code=404, detail="post not found")
#     return text_posts.get(id)

# @app.post("/posts") 
# def create_post(post: PostCreate) -> PostResponse:
#     new_post = {"title": post.title, "content": post.content}
#     text_posts[max(text_posts.keys()) + 1] = new_post
#     return new_post


#upload
# 2. UPDATE YOUR EXISTING UPLOAD ROUTE LINE BY LINE
@app.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    caption: str = Form(""),
    session: AsyncSession = Depends(get_async_session),
    user: User = Depends(current_active_user)
):
    file_bytes = await file.read()
    
    # Uploading directly using the modern v5.x structure
    ik_response = imagekit.files.upload(
        file=file_bytes,
        file_name=file.filename,
        folder="/user_posts"  # Passed cleanly as a direct parameter!
    )
    
    post = Post(
        caption=caption,
        url=ik_response.url,               
        file_type="photo", 
        file_name=ik_response.name,   
        user_id=user.id
    )
    
    session.add(post)
    await session.commit()
    await session.refresh(post)
    
    return post

@app.get("/feed")
async def get_feed(
    session: AsyncSession = Depends(get_async_session)
):
    # Fetch posts along with the user's email if available
    result = await session.execute(
        select(Post, User.email)
        .outerjoin(User, Post.user_id == User.id)
        .order_by(Post.created_at.desc())
    )
    posts_list = []
    for row in result.all():
        post, email = row
        posts_list.append({
            "id": post.id,
            "caption": post.caption,
            "url": post.url,
            "file_type": post.file_type,
            "file_name": post.file_name,
            "created_at": post.created_at,
            "user_id": post.user_id,
            "user_email": email
        })
    return {"posts": posts_list}

# ==========================================================
# 🌟 DELETE ROUTE (Matches Tim's exact tutorial)
# ==========================================================
@app.delete("/posts/{post_id}")
async def delete_post(
    post_id: str, 
    session: AsyncSession = Depends(get_async_session), 
    user: User = Depends(current_active_user) # 🔒 1. Added the security door guard!
):
    try:
        # 🛠️ 2. Convert the incoming string parameter into a proper UUID object
        post_uuid = uuid.UUID(post_id)

        # 🎯 3. FIXED: Pass post_uuid instead of post_id so it matches the DB type!
        statement = select(Post).where(Post.id == post_uuid)
        result = await session.execute(statement)
        post = result.scalars().first()

        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        # 🛡️ 4. Ownership Check: Only let the owner delete it!
        if post.user_id != user.id:
            raise HTTPException(status_code=403, detail="You don't have permission to delete this post")

        await session.delete(post)
        await session.commit()

        return {"success": True, "message": "Post deleted successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/auth/me", response_model=UserRead)
async def get_me(user: User = Depends(current_active_user)):
    return user

# Serve static files
app.mount("/static", StaticFiles(directory="app/static"), name="static")

@app.get("/")
async def read_index():
    return FileResponse("app/static/index.html")

    
