# WebUntis APIs at HTL Leonding: Developer Research Report

## Executive findings and school-specific verification

HTL Leonding’s current WebUntis host is live at `https://htl-leonding.webuntis.com/`; requesting the root currently returns the WebUntis single-page application shell. HTL Leonding’s own website identifies the school at Limesstraße 12–14, 4060 Leonding, with Austrian school code `410427`. citeturn610563view4turn610563view5

The most important architectural point is that there is **not one WebUntis API**. There are several generations and layers with very different support status:

| API surface | Status | Typical use | Authentication |
|---|---|---|---|
| Untis Platform REST / OneRoster | **Official, current, supported** | Production integrations, master data, timetable, exams, absences, lessons | OAuth2/OIDC |
| External timetable/class-register REST | **Official, current** | Timetable and absence integrations | Platform OAuth2 token |
| Legacy `jsonrpc.do` | **Historically official, still operational for compatible accounts** | Small scripts, school projects, timetable/master data | Username/password → session cookie |
| Mobile REST | **Undocumented / reverse-engineered** | What mobile-style clients use | Username/password → JWT |
| View REST | **Undocumented / reverse-engineered** | Current browser/mobile UI data, homework, messages, newer timetable views | JWT/cookies and tenant context |
| Internal JSON-RPC | **Undocumented / reverse-engineered** | App/QR-code authentication and internal operations | TOTP/QR-derived credentials |
| Legacy cookie REST | **Undocumented / reverse-engineered** | Homework, exams and older browser functionality | Session cookie/JWT |

UntisPlus’s current API survey makes this distinction explicitly: the supported Platform APIs are separated from the old externally specified JSON-RPC interface and from endpoints reverse-engineered from Untis web/mobile clients. citeturn610563view3

For **HTL Leonding specifically**, the current technical school identifier is very likely `htl-leonding`. Untis’s migration to personalized addresses changed schools from old server-plus-school-name combinations to URLs where the personalized hostname and `?school=` value use the same technically valid slug—for example `schoene-schule.webuntis.com/WebUntis/?school=schoene-schule`. Applying that documented rule to the verified current host makes `htl-leonding` the appropriate first value to use with legacy APIs. citeturn833146view6

There is unusually good historical evidence for this school. An HTL Leonding-hosted student project documents that the school formerly used:

```text
https://mese.webuntis.com/WebUntis/jsonrpc.do?school=htbla linz leonding
```

with `authenticate`, `getTeachers`, and `getTimetable`. That is useful confirmation that `"HTBLA LINZ-LEONDING"` was historically associated with the WebUntis tenant, but **the old `mese.webuntis.com` host and space-containing `htbla linz leonding` parameter should not be treated as the current API coordinates** after Untis’s hostname migration. citeturn610563view6turn833146view6

I could verify the current HTL host publicly, but I did **not** find a reliable public source exposing HTL Leonding’s current numeric Platform `tenantId`, nor evidence proving that anonymous timetable access is enabled. Those should therefore be treated as unknown until discovered through an authenticated session, official Platform activation, or the school-search mechanism described below. The school’s use of a particular SSO provider also cannot safely be inferred merely from its website or Microsoft accounts.

## API surfaces and available data

### Official Untis Platform APIs

Untis’s current integration architecture uses a **central API gateway**, not the individual school hostname. The production base is:

```text
https://api.webuntis.com/
```

and the integration/test environment is:

```text
https://api.integration.webuntis.dev/
```

Platform resource APIs generally live below:

```text
/WebUntis/api/rest/extern/v{version}/{resource}
```

while OneRoster resources use:

```text
/ims/oneroster/v1p1/{resource}
```

Untis explicitly says authentication and Platform API traffic should go through those central gateways rather than through a school’s personalized WebUntis host. Production access requires a registered/approved Platform application. citeturn610563view0turn610563view1

The current official API catalog is considerably broader than the old JSON-RPC API. It covers management APIs for students, teachers, classes, legal guardians and users, plus read-oriented APIs for timetable data, student absences/class register, exams, lessons, rooms and subjects. Access is controlled per Platform application and, where a user-context token is used, additionally by the logged-in user’s role and school membership. citeturn833146view3

For the resources requested in your question, the practical state is:

| Data | Official Platform support | Legacy / internal alternatives | Important caveat |
|---|---|---|---|
| Timetable | **Yes, v3 recommended** | JSON-RPC `getTimetable`; View REST | Platform v1/v2 timetable APIs are deprecated |
| Substitutions/cancellations | **Yes**, represented in timetable data | JSON-RPC/View REST | Not necessarily a separate “substitutions endpoint” |
| Classes | **Yes**, class-management API | `getKlassen`, View REST | Platform “class” means organizational class |
| Teachers | **Yes**, teacher-management API | `getTeachers`, View REST | Permission-controlled |
| Rooms | **Yes**, room API | `getRooms`, View REST | Platform room API is read-only |
| Subjects | **Yes** | `getSubjects`, View REST | Read-only in Platform |
| Exams | **Yes**, v1 | JSON-RPC/library methods, View REST | Requires corresponding permissions/module/data |
| Absences | **Yes**, class-register API | JSON-RPC-related methods/View REST | Class Register module is required |
| Lessons | **Yes**, v1 | JSON-RPC indirectly/View REST | Useful for teacher/student relationships |
| Homework | **No current public Platform homework API found** | View REST / legacy cookie REST | Reverse-engineered route only |
| Messages | Current Platform support exists | View REST | Separate from legacy JSON-RPC timetable API |

The official timetable API is now at **v3**. It supports filters by date range and resources such as classes, students, teachers, rooms and lessons, and includes substitutions, cancellations and room changes in its period model. It also supports incremental synchronization using modification timestamps. Deleted periods are intentionally fetched separately through:

```text
GET /WebUntis/api/rest/extern/v3/timetable/deleted-periods
```

and Untis recommends fetching changed and deleted periods atomically when synchronizing. citeturn610563view2

The absence/class-register API is official but depends on the school having the appropriate class-register functionality. Untis documents three relevant operations: aggregated student absence times, unprocessed student absences, and lesson-level student absences. One concrete published path is:

```text
/WebUntis/api/rest/extern/v1/classreg/students/absencetimes
```

with a school-year parameter. citeturn833146view0

The exams API is official and read-only, with operations for exams and exam types. The lessons API is also read-only and is particularly useful when mapping classes, subjects, teachers and students because it exposes lesson relationships rather than forcing you to infer teaching assignments from a class object. citeturn833146view1turn833146view2

A notable omission is **homework**. I found no current homework resource in Untis’s supported Platform API catalog. Current community documentation instead maps homework to internal View REST calls such as `classreg/homework/meta` and `classreg/homework/list`, which are derived from browser/mobile behavior rather than guaranteed public contracts. citeturn833146view9turn610563view3

### Legacy JSON-RPC

The old API endpoint remains conceptually:

```text
https://<school-host>/WebUntis/jsonrpc.do?school=<technical-school-name>
```

It speaks JSON-RPC 2.0 and historically exposes methods including authentication/logout, timetable, school years, subjects, teachers, students, rooms, classes, departments, holidays and time-grid/status information. The community’s current consolidated reference classifies the API as an externally specified legacy interface rather than an internal reverse-engineered one. citeturn610563view3

For HTL Leonding, a reasonable current starting point is therefore:

```text
https://htl-leonding.webuntis.com/WebUntis/jsonrpc.do?school=htl-leonding
```

The host is verified, and the school slug follows Untis’s documented personalized-address convention; the actual JSON-RPC call itself was not authenticated or POST-tested because no credentials were supplied. citeturn610563view4turn833146view6

Legacy JSON-RPC’s main advantage is that it is simple and works well for personal scripts where the school still permits password login and the user has the necessary WebUntis permissions. Its main disadvantages are that it is old, tied to WebUntis account/session semantics, does not expose everything the current apps can do, and is no longer viable for a user with WebUntis 2FA enabled: Untis explicitly changed WebUntis so that the old JSON-RPC API cannot be called with such users. citeturn833146view5

### Mobile, View REST and other internal interfaces

Reverse-engineering of current clients reveals a second ecosystem that is much richer but unsupported. The community reference currently identifies:

```text
/WebUntis/api/mobile/v2/<school>/authentication
/WebUntis/api/rest/view/v1/...
/WebUntis/api/rest/view/v2/...
/WebUntis/api/rest/view/v3/...
/WebUntis/api/rest/view/v4/...
/WebUntis/jsonrpc_intern.do
```

The mobile authentication endpoint exchanges credentials for a JWT, while View REST calls generally use bearer tokens plus tenant/school context and sometimes existing cookies. Internal JSON-RPC supports app-style TOTP/QR authentication. These endpoints are **reverse-engineered and can change without notice**. citeturn610563view3turn833146view7

The View REST catalog is interesting because it includes functionality absent from the public legacy API and, in some cases, from the official Platform APIs: timetable grid/search/entry endpoints, teachers/students/subjects/rooms, exams, homework/class-register operations, absence views and messaging. Examples observed by the community include:

```text
GET  /WebUntis/api/rest/view/v1/app/data
GET  /WebUntis/api/rest/view/v1/teachers
GET  /WebUntis/api/rest/view/v1/students
GET  /WebUntis/api/rest/view/v1/rooms
GET  /WebUntis/api/rest/view/v1/exams
GET  /WebUntis/api/rest/view/v1/classreg/homework/meta
POST /WebUntis/api/rest/view/v1/classreg/homework/list
GET  /WebUntis/api/rest/view/v4/classreg/absences
```

Those paths should be considered implementation details of WebUntis clients, **not an Untis-supported integration contract**. citeturn833146view9

## Authentication, school discovery, and SSO

### Official Platform authentication

Untis supports two modern patterns. A server-to-server integration uses **OAuth2 Client Credentials**; a user-facing integration uses **OpenID Connect Authorization Code**, with PKCE support. A school can itself federate WebUntis login to systems such as Microsoft 365, LDAP, SAML or another OIDC provider, but an integration application still authenticates against the Untis Platform’s OAuth/OIDC layer rather than directly implementing the school’s upstream IdP protocol. citeturn610563view1turn833146view4

The token endpoint is tenant-scoped:

```text
https://api.webuntis.com/WebUntis/api/sso/v3/<TENANT_ID>/token
```

For server-to-server authentication, Untis documents HTTP Basic authentication using the Platform-issued client identifier and password. Importantly, that password is a credential generated for the Platform integration and should not be confused with a normal user password or an arbitrary OIDC client secret. Access tokens are intentionally short lived—currently documented at about three minutes. citeturn610563view1

User-facing OIDC authorization begins at:

```text
GET https://api.webuntis.com/WebUntis/api/sso/v3/<TENANT_ID>/authorize
```

with the usual `response_type=code`, `client_id`, `redirect_uri`, `scope` and `nonce` parameters. Only v3 of those SSO endpoints is currently supported; Untis states that v1/v2 have been shut down. citeturn833146view4

Platform authorization is granular. Server-to-server calls receive the permissions configured for the registered application. User-context calls are constrained by **both** the application permissions and the user’s own role/membership. Thus a valid token does not imply that you can query every teacher, student, absence or timetable. citeturn833146view3

### HTL Leonding SSO considerations

There is not enough public evidence to assert that HTL Leonding’s WebUntis tenant currently uses Microsoft 365, SAML, LDAP or local WebUntis credentials as its login authority. Consequently, any design that assumes “Microsoft SSO because the school has Microsoft accounts” would be speculative.

This distinction matters particularly for JSON-RPC. If your own WebUntis login is a local username/password and does not have 2FA, legacy `authenticate` may work. If your account is SSO-only, or if 2FA is enabled, automating your identity-provider password through JSON-RPC is not a sound design; Untis has explicitly disabled legacy JSON-RPC authentication for 2FA-enabled users. The supported solution for a real integration is Platform OAuth/OIDC, while QR/TOTP/mobile authentication belongs to the reverse-engineered client surface. citeturn833146view5turn610563view1turn833146view7

### Discovering the school and tenant identifiers

There are three identifiers that are easy to conflate:

| Identifier | HTL Leonding status | Purpose |
|---|---|---|
| Display/school name | `HTBLA LINZ-LEONDING` historically verified | Human-facing school identity/search |
| Current URL/technical slug | `htl-leonding` — high-confidence inference from current host and Untis naming rules | School-specific legacy URLs |
| Platform `tenantId` | **Not publicly verified in this research** | Modern OAuth/OIDC and Platform APIs |
| Austrian school code | `410427` | Government/school identity; not a WebUntis API tenant ID |

HTL Leonding’s official site confirms `410427`, but that should not be substituted for an Untis `tenantId`. citeturn610563view5

For official Platform integrations, the tenant identifier is supplied as part of application activation/credential provisioning and is then used in OAuth endpoints. Untis has deliberately moved authorization endpoints from human-editable school names to stable tenant IDs. citeturn610563view1turn833146view5

There is also an **unofficial/reverse-engineered** global school-search call:

```text
POST https://schoolsearch.webuntis.com/schoolquery2
```

using JSON-RPC method `searchSchool`. Community documentation reports response fields including school ID, display name, login name, server URL and `tenantId`. This is useful for client discovery but is not part of the current supported developer Platform contract, so it should not be the foundation of a production integration. citeturn833146view8

A typical discovery request is:

```bash
curl -sS 'https://schoolsearch.webuntis.com/schoolquery2' \
  -H 'Content-Type: application/json' \
  --data '{
    "id": "school-search",
    "jsonrpc": "2.0",
    "method": "searchSchool",
    "params": [{
      "search": "HTBLA LINZ-LEONDING"
    }]
  }'
```

The structure above follows the currently reverse-engineered school-search protocol; because it is undocumented by Untis’s supported Platform documentation, code using it should tolerate fields disappearing or changing. citeturn833146view8

## Practical request examples

### Legacy JSON-RPC with `curl`

For a personal experiment, this is the smallest useful login request. The current host is verified; `htl-leonding` as the `school` value is based on Untis’s current personalized-host naming convention rather than a credentialed POST verification. citeturn610563view4turn833146view6turn610563view6

```bash
BASE='https://htl-leonding.webuntis.com/WebUntis'
SCHOOL='htl-leonding'

curl -sS \
  -c webuntis.cookies \
  -H 'Content-Type: application/json' \
  --data '{
    "id": "login",
    "jsonrpc": "2.0",
    "method": "authenticate",
    "params": {
      "user": "'"$WEBUNTIS_USER"'",
      "password": "'"$WEBUNTIS_PASSWORD"'",
      "client": "benji-dev"
    }
  }' \
  "$BASE/jsonrpc.do?school=$SCHOOL"
```

A subsequent class lookup reuses the authenticated session:

```bash
curl -sS \
  -b webuntis.cookies \
  -H 'Content-Type: application/json' \
  --data '{
    "id": "classes",
    "jsonrpc": "2.0",
    "method": "getKlassen",
    "params": {}
  }' \
  "$BASE/jsonrpc.do?school=$SCHOOL"
```

A timetable call uses an element ID and element type. In the legacy model, common element types are class `1`, teacher `2`, subject `3`, room `4` and student `5`. The exact fields returned depend on WebUntis permissions and configuration. citeturn610563view3

```bash
curl -sS \
  -b webuntis.cookies \
  -H 'Content-Type: application/json' \
  --data '{
    "id": "tt",
    "jsonrpc": "2.0",
    "method": "getTimetable",
    "params": {
      "options": {
        "element": {
          "id": 123,
          "type": 1
        },
        "startDate": "20261124",
        "endDate": "20261130",
        "showBooking": true,
        "showInfo": true,
        "showSubstText": true,
        "showLsText": true,
        "showLsNumber": true
      }
    }
  }' \
  "$BASE/jsonrpc.do?school=$SCHOOL"
```

Do not put your actual password directly in shell history. Environment variables, `systemd-creds`, a secret manager, or an interactive prompt are preferable. Also note that the request will fail by design if that WebUntis user has 2FA enabled. citeturn833146view5

### Python with `python-webuntis`

`python-webuntis` is currently a credible choice for legacy JSON-RPC scripting: PyPI shows version `0.1.25`, released July 8, 2026, and the maintainers explicitly state that the project is being maintained again. It is BSD-3-Clause licensed. citeturn610563view7

On Arch Linux, keeping this in a project virtual environment avoids modifying the system Python installation:

```bash
python -m venv .venv
source .venv/bin/activate
pip install webuntis
```

A minimal client would look like:

```python
import os
import webuntis

session = webuntis.Session(
    server="htl-leonding.webuntis.com",
    school="htl-leonding",
    username=os.environ["WEBUNTIS_USER"],
    password=os.environ["WEBUNTIS_PASSWORD"],
    useragent="benji-dev",
)

with session.login():
    print(session.schoolyears())
    print(session.klassen())
    print(session.teachers())
    print(session.rooms())
```

This wrapper targets the legacy API rather than the modern Platform APIs, so its convenience does not change the authentication and 2FA limitations of `jsonrpc.do`. citeturn610563view7turn833146view5

### Official Platform Client Credentials

An approved integration uses the central Platform host and a known tenant ID, not `htl-leonding.webuntis.com`. The exact credentials come from Untis’s Platform application activation process. citeturn610563view0turn610563view1

```bash
TOKEN="$(
  curl -sS \
    -u "$UNTIS_CLIENT_ID:$UNTIS_PLATFORM_PASSWORD" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    -d 'grant_type=client_credentials' \
    "https://api.webuntis.com/WebUntis/api/sso/v3/$UNTIS_TENANT_ID/token" \
  | jq -r '.access_token'
)"
```

The current timetable API can then be called with the bearer token:

```bash
curl -sS \
  -H "Authorization: Bearer $TOKEN" \
  'https://api.webuntis.com/WebUntis/api/rest/extern/v3/timetable?start=2026-11-24&end=2026-11-30'
```

The exact set of filters and the records visible to the application depend on the registered application permissions. For synchronization, use the official `dateLastModifiedAfter` mechanism and also query `deleted-periods` rather than repeatedly downloading whole school years. citeturn610563view2turn833146view3

### User-context OIDC

A supported user-context application begins with an authorization redirect similar to:

```text
https://api.webuntis.com/WebUntis/api/sso/v3/$TENANT_ID/authorize
  ?response_type=code
  &scope=openid%20roster-core.readonly
  &client_id=$CLIENT_ID
  &redirect_uri=$REDIRECT_URI
  &nonce=$NONCE
```

The returned authorization code is exchanged at the tenant’s `/token` endpoint. Untis recommends standard OIDC semantics and supports PKCE; redirect URIs must match the Platform application registration. citeturn833146view4turn610563view1

## Public access, permissions, limits, and libraries

“Public API” in older WebUntis discussions can be misleading. The legacy JSON-RPC API was externally documented and therefore often called the “public API”, but ordinary calls generally still require a WebUntis account and are permission-gated. By contrast, some schools configure genuinely anonymous timetable access in WebUntis; current community reverse engineering shows client mechanisms for anonymous access, but whether **HTL Leonding enables that feature was not verified**. citeturn610563view3turn833146view7

The modern Platform API is definitively not anonymous. Its permissions are attached to a registered application, and user-context calls are further restricted by the user’s roles. A `403` should therefore be treated as an authorization/configuration issue rather than evidence that an endpoint does not exist. citeturn833146view3

Untis documents a Platform API rate limit of **40 requests per second**. For large synchronization jobs, it recommends off-peak processing—roughly 19:00–05:00 on weekdays or weekends—and specifically advises avoiding the morning peak around 06:00–09:00. Platform request and response payloads are limited to 10 MB. citeturn610563view0

I found no comparable official numeric rate limit for legacy JSON-RPC, mobile REST or View REST. That does **not** imply unlimited usage; it means the limit is undocumented in the public materials reviewed. For those interfaces, conservative batching, caching and backoff are prudent, particularly because the internal endpoints are designed for interactive official clients rather than bulk extraction. The Platform APIs are preferable for high-volume synchronization precisely because their operational contract is documented. citeturn610563view0turn610563view3

The most relevant reusable libraries/projects as of November 24, 2026 are:

| Project | Language | Current status | Recommendation |
|---|---|---|---|
| `python-webuntis/python-webuntis` / PyPI `webuntis` | Python | `0.1.25`, released Jul 8 2026; maintained again | **Best simple legacy JSON-RPC choice in Python** |
| `SchoolUtils/WebUntis` / npm `webuntis` | TypeScript/JavaScript | npm `2.2.1`; actively published within the past year | Reasonable Node option, still unofficial |
| `UntisPlus/webuntis-apis` | Documentation/spec/examples | Broad current reverse-engineering + official-spec aggregation | **Excellent research/reference source**, not an official Untis SDK |
| Direct Platform REST/OIDC | Any language | Official current interface | **Recommended for production integration** |

PyPI’s metadata confirms the Python package’s July 2026 release and verified publishing provenance. citeturn610563view7 The Node package currently reports version `2.2.1`, MIT licensing, and a publication within the preceding year, while its repository describes it as a Node wrapper around the WebUntis JSON-RPC API and explicitly states that it is not an Untis product. citeturn833146view10turn833146view11

`UntisPlus/webuntis-apis` is especially useful when you need to understand what the official mobile/web clients are doing: it separates officially published APIs from reverse-engineered ones, includes OpenAPI material, sample payloads and runnable examples, and documents school discovery, mobile authentication and View REST. Its value is primarily as an implementation/research reference; its reverse-engineered sections do not gain official support merely because they are well documented. citeturn610563view3

## Security, supportability, and practical recommendations

For **a personal HTL Leonding timetable script**, legacy JSON-RPC is the lowest-friction path if your actual WebUntis account has a direct usable password, has no 2FA, and your account permissions expose the required resources. Start with `https://htl-leonding.webuntis.com/WebUntis/jsonrpc.do?school=htl-leonding`, verify `authenticate`, and then use `python-webuntis` or a small HTTP client for `getTimetable`, `getKlassen`, `getTeachers`, `getRooms` and related calls. The school slug is a high-confidence inference from Untis’s current address convention, while the historical HTL-specific documentation confirms that the same tenant previously supported JSON-RPC under its old host/name. citeturn833146view6turn610563view6turn610563view7

For **accounts using 2FA or SSO**, do not build a script around capturing or replaying an IdP password. Legacy JSON-RPC is explicitly disabled for 2FA-enabled users, while Untis’s supported user authentication model is OIDC Authorization Code through the Platform. QR/TOTP/internal authentication used by community clients can technically bridge some personal-client cases, but it involves long-lived app credentials and undocumented APIs; those secrets should be treated with the same care as an account credential. citeturn833146view5turn610563view1turn833146view7

For **a school-approved or production service**, use the Untis Platform APIs. Register a Platform application, obtain HTL Leonding’s tenant-specific activation credentials, develop against `api.integration.webuntis.dev`, request only the permissions you need, and move to `api.webuntis.com` for production. Use timetable v3, the official absence/class-register API, exams, lessons and master-data endpoints rather than depending on browser internals. citeturn610563view0turn610563view1turn610563view2turn833146view0

For **homework**, the situation is materially different: the supported Platform catalog I found does not expose a homework API, while the current WebUntis web/mobile clients use internal View REST operations for homework. If homework is central to your project, you therefore have to choose between omitting it, getting guidance from Untis/the school about an integration not present in the public catalog, or accepting the breakage/support risk of the reverse-engineered View API. citeturn833146view9turn610563view3

For **anonymous/public data**, do not assume that HTL Leonding has enabled a public timetable merely because WebUntis supports public timetable configurations elsewhere. No public HTL-specific timetable response was verified in this research. The safe implementation strategy is to detect anonymous access as an optional capability and fall back to authenticated access rather than hard-coding it as available. citeturn833146view7turn610563view4

Finally, avoid treating internal WebUntis APIs as stable even when they work well. `mobile/v2`, `rest/view`, `jsonrpc_intern.do` and legacy cookie REST are observed implementation details of Untis clients, while the Platform APIs are the contract Untis currently documents for integrations. The distinction matters for security fixes, schema changes, authentication changes and long-term maintenance; the 2FA restriction added to legacy JSON-RPC is a concrete example of server-side behavior changing for security reasons. citeturn610563view3turn833146view5