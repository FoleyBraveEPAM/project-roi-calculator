# CLAUDE.md — Project Instructions

## Preferred Languages
- **Python** — scripting, automation, data processing, backend services
- **JavaScript** — frontend, Node.js backend, APIs
- **C#** — .NET applications, Windows services, enterprise integrations

## Database
- **Microsoft SQL Server (local)** — default database for all data storage
- Use T-SQL syntax
- Prefer Entity Framework Core for C# ORM; use pyodbc or SQLAlchemy for Python

## Authentication
- **Microsoft Office 365** via Azure AD / Microsoft Identity Platform
- Account: `martin_ryan@epam.com`
- Use MSAL (Microsoft Authentication Library) for auth flows
- Prefer OAuth 2.0 / OpenID Connect with O365 as the identity provider

## General Preferences
- Keep solutions simple and avoid over-engineering
- Do not add unnecessary comments, docstrings, or type annotations to unchanged code
- Prefer editing existing files over creating new ones
- Do not auto-commit — always ask before committing or pushing
