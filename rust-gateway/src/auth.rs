use std::sync::Arc;

use axum::{
    async_trait,
    extract::{FromRef, FromRequestParts},
    http::{header, request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;

use crate::AppState;

#[derive(Debug, Deserialize)]
struct SimpleJwtClaims {
    user_id: i64,
    token_type: Option<String>,
    #[allow(dead_code)]
    exp: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub id: i64,
    pub username: String,
    pub first_name: String,
    pub last_name: String,
    pub email: String,
    pub is_staff: bool,
    pub is_superuser: bool,
    pub profile_id: Option<i64>,
    pub disciplina: String,
    pub escola: String,
    pub pontos: i64,
    pub status_conta: String,
    pub is_frozen: bool,
    pub in_deletion_limbo: bool,
    pub aparecer_no_ranking: bool,
}

impl AuthUser {
    pub fn display_name(&self) -> String {
        if !self.first_name.trim().is_empty() {
            self.first_name.clone()
        } else {
            self.username.clone()
        }
    }

    pub fn full_name_or_username(&self) -> String {
        let full = format!("{} {}", self.first_name.trim(), self.last_name.trim())
            .trim()
            .to_string();
        if !full.is_empty() {
            full
        } else if !self.first_name.trim().is_empty() {
            self.first_name.clone()
        } else {
            self.username.clone()
        }
    }
}

pub struct AuthRejection {
    status: StatusCode,
    message: &'static str,
    code: Option<&'static str>,
}

impl IntoResponse for AuthRejection {
    fn into_response(self) -> Response {
        let body = match self.code {
            Some(code) => json!({
                "detail": self.message,
                "erro": self.message,
                "code": code,
            }),
            None => json!({
                "detail": self.message,
                "erro": self.message,
            }),
        };
        (self.status, Json(body)).into_response()
    }
}

pub fn nivel_por_pontos(pontos: i64) -> &'static str {
    if pontos <= 100 {
        "🌱 Prof. Conectado(a)"
    } else if pontos <= 400 {
        "📖 Curador(a) Pedagógico(a)"
    } else if pontos <= 1000 {
        "💡 Mentor(a) de Inovação"
    } else {
        "🦉 Embaixador(a) do Saber"
    }
}

pub async fn load_auth_user_from_token(
    state: &AppState,
    token: &str,
) -> Result<AuthUser, AuthRejection> {
    if state.config.secret_key.is_empty() {
        return Err(AuthRejection {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: "SECRET_KEY não configurada no gateway.",
            code: None,
        });
    }

    let mut validation = Validation::new(Algorithm::HS256);
    validation.validate_exp = true;

    let decoded = decode::<SimpleJwtClaims>(
        token,
        &DecodingKey::from_secret(state.config.secret_key.as_bytes()),
        &validation,
    )
    .map_err(|_| AuthRejection {
        status: StatusCode::UNAUTHORIZED,
        message: "Token inválido ou expirado.",
        code: Some("token_not_valid"),
    })?;

    if let Some(ref tt) = decoded.claims.token_type {
        if tt != "access" {
            return Err(AuthRejection {
                status: StatusCode::UNAUTHORIZED,
                message: "Tipo de token inválido.",
                code: Some("token_not_valid"),
            });
        }
    }

    let row = sqlx::query(
        r#"
        SELECT
            u.id, u.username, u.first_name, u.last_name, u.email,
            u.is_staff, u.is_superuser, u.is_active,
            p.id AS profile_id,
            COALESCE(p.disciplina, 'Outra') AS disciplina,
            COALESCE(p.escola, '') AS escola,
            COALESCE(p.pontos, 0) AS pontos,
            COALESCE(p.status_conta, 'Aprovado') AS status_conta,
            COALESCE(p.is_frozen, 0) AS is_frozen,
            COALESCE(p.in_deletion_limbo, 0) AS in_deletion_limbo,
            COALESCE(p.aparecer_no_ranking, 1) AS aparecer_no_ranking
        FROM auth_user u
        LEFT JOIN kipo_playground_profile p ON p.user_id = u.id
        WHERE u.id = ?
        "#,
    )
    .bind(decoded.claims.user_id)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| AuthRejection {
        status: StatusCode::INTERNAL_SERVER_ERROR,
        message: "Erro ao consultar usuário.",
        code: None,
    })?;

    let row = row.ok_or(AuthRejection {
        status: StatusCode::UNAUTHORIZED,
        message: "Usuário não encontrado.",
        code: Some("user_not_found"),
    })?;

    let is_active: bool = row.try_get("is_active").unwrap_or(false);
    let in_limbo: bool = row.try_get("in_deletion_limbo").unwrap_or(false);
    if !is_active || in_limbo {
        return Err(AuthRejection {
            status: StatusCode::UNAUTHORIZED,
            message: "Conta inativa ou em processo de exclusão.",
            code: Some("user_inactive"),
        });
    }

    Ok(AuthUser {
        id: row.try_get("id").unwrap_or(0),
        username: row.try_get("username").unwrap_or_default(),
        first_name: row.try_get("first_name").unwrap_or_default(),
        last_name: row.try_get("last_name").unwrap_or_default(),
        email: row.try_get("email").unwrap_or_default(),
        is_staff: row.try_get("is_staff").unwrap_or(false),
        is_superuser: row.try_get("is_superuser").unwrap_or(false),
        profile_id: row.try_get::<Option<i64>, _>("profile_id").ok().flatten(),
        disciplina: row.try_get("disciplina").unwrap_or_else(|_| "Outra".to_string()),
        escola: row.try_get("escola").unwrap_or_default(),
        pontos: row.try_get("pontos").unwrap_or(0),
        status_conta: row.try_get("status_conta").unwrap_or_else(|_| "Aprovado".to_string()),
        is_frozen: row.try_get("is_frozen").unwrap_or(false),
        in_deletion_limbo: in_limbo,
        aparecer_no_ranking: row.try_get("aparecer_no_ranking").unwrap_or(true),
    })
}

fn extract_bearer_token(parts: &Parts) -> Option<&str> {
    let raw = parts.headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let trimmed = raw.trim();
    if trimmed.len() > 7 && trimmed[..7].eq_ignore_ascii_case("bearer ") {
        Some(trimmed[7..].trim())
    } else {
        None
    }
}

#[async_trait]
impl<S> FromRequestParts<S> for AuthUser
where
    Arc<AppState>: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AuthRejection;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = Arc::<AppState>::from_ref(state);
        let token = extract_bearer_token(parts).ok_or(AuthRejection {
            status: StatusCode::UNAUTHORIZED,
            message: "Credenciais de autenticação não fornecidas.",
            code: None,
        })?;
        load_auth_user_from_token(&app_state, token).await
    }
}

pub struct SuperuserAuth(pub AuthUser);

#[async_trait]
impl<S> FromRequestParts<S> for SuperuserAuth
where
    Arc<AppState>: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AuthRejection;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let user = AuthUser::from_request_parts(parts, state).await?;
        if !user.is_superuser {
            return Err(AuthRejection {
                status: StatusCode::FORBIDDEN,
                message: "Acesso restrito a superusuários.",
                code: None,
            });
        }
        Ok(SuperuserAuth(user))
    }
}
