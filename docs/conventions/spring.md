# Spring 개발 관례

신규 프로젝트 기본값은 프로젝트 지침이나 합리적인 기존 관례가 없는 경우에 적용한다. 현재 계약과 도구 제약을 존중하고 책임이 생길 때 필요한 구조·의존성만 추가한다.

## 신규 프로젝트 기본값

### 코드 배치와 작성

- 루트 패키지 바로 아래에 기능을 도메인별로 배치한다. 별도의 `domain` 계층은 기존 모듈 경계 등 분명한 책임이 있을 때 사용한다. 도메인 안에 실제 책임에 따라 `controller`, `service`, `repository`, `entity`, `dto`, `client`, `exception`, `mapper`를 둔다. API DTO는 `dto/request`, `dto/response`에 두고 나머지 데이터 객체는 해당 책임이 있는 위치에 둔다.
- 애플리케이션 전반의 책임은 `global`에 둔다. 도메인 고유의 기능과 해당 HTTP 엔드포인트는 그 도메인에 둔다. `global/config`, `global/exception`, `global/entity`, `global/security`, `global/dto`는 해당 책임이 생길 때 만든다. 공통 설정 클래스는 `global/config`에 책임이 드러나는 이름으로 두고, 규모나 변경 이유가 달라질 때 분리한다.
- `Controller`·`Service`·`Client`, `Request`·`Response`처럼 기술적 역할이 드러나는 이름을 프로젝트 관례에 맞춰 쓴다.
- 독립 계약을 표현하는 DTO와 다른 클래스에서 참조하는 공개 계약 타입은 책임에 맞는 패키지의 별도 파일로 분리한다. 구현 내부에서만 사용하는 작은 보조 `record`는 중첩할 수 있다.
- 프로젝트 포맷터 설정을 우선한다. `var`보다 명시적인 타입을 우선하고, 긴 메서드 선언과 생성자 호출은 파라미터나 인자 경계에서 줄을 나눈다. `record` 헤더는 컴포넌트 개수와 관계없이 각 컴포넌트를 별도 줄에 들여쓴다. 메서드 체인은 첫 호출을 수신 객체나 클래스와 같은 줄에 두고 주요 호출 단위로 줄을 나눈다. Stream API, AssertJ, Spring Security DSL에도 같은 기준을 적용하며 짧고 단순한 체인은 한 줄에 쓸 수 있다.

### HTTP 응답과 DTO·입력 검증 기본값

- REST Controller 클래스와 요청 처리 메서드는 `public`으로 선언하는 것을 기본으로 한다. 일반 HTTP 응답은 `ResponseEntity<T>`를 기본으로 하고, 본문이 없으면 `ResponseEntity<Void>`를 쓴다. 상태 코드와 필요한 헤더는 HTTP 계약에 맞춘다. 스트리밍과 뷰 렌더링 등은 웹 스택에 맞는 반환 방식을 사용한다. 공통 예외 처리기의 오류 응답은 [오류 처리와 로깅](#오류-처리와-로깅)을 따른다.
- 불변 Request·Response DTO와 내부 데이터 객체는 `record`를 우선한다. 가변 상태나 사용하는 기술의 제약이 있으면 일반 클래스를 쓴다. API 입출력에는 Entity와 분리된 DTO를 기본으로 사용한다.
- 단순한 변환에는 `from()` 등의 정적 팩토리를 사용한다. 복잡하거나 반복되는 변환은 Mapper로 분리하며, MapStruct는 반복 제거·유지보수 효과가 의존성 도입 비용을 정당화할 때 사용한다. `CursorResponse`처럼 여러 API가 동일한 계약을 공유할 때 `global/dto`에 공통 DTO를 둔다. 성공 응답의 공통 Wrapper는 API 계약에 필요한 경우에 사용한다.

### Lombok과 객체 생성 기본값

- 신규 Spring 프로젝트에서는 Lombok을 기본 선택으로 검토한다. 반복 코드 감소 효과가 있고 도구 체인과 호환될 때 의존성을 추가한다. 기존 프로젝트에 Lombok이 없으면 반복 코드 감소 효과와 Java 도구 체인·애너테이션 처리·IDE·CI 호환성 및 유지 비용을 비교해 도입 여부를 정한다. Lombok을 쓰는 코드에서는 필요한 읽기 접근자에 `@Getter`를 활용한다.
- 의존성은 `private final` 필드와 생성자로 주입한다. Lombok을 사용하는 프로젝트에서 필드 할당만 필요한 생성자에는 `@RequiredArgsConstructor`를 우선한다. 주입 대상을 구분하는 파라미터 애너테이션이나 별도 초기화가 필요하면 명시적 생성자를 사용할 수 있다. 필드 주입은 레거시 또는 프레임워크 제약이 있는 경우로 제한한다.
- JPA Entity는 일반 클래스로 작성하고 `protected` 기본 생성자를 둔다. Lombok을 사용하면 `@NoArgsConstructor(access = AccessLevel.PROTECTED)`를 활용한다. `@Data`를 피하고 `@Setter`와 `@AllArgsConstructor`는 실제로 필요한 생성·변경 경로에 한정한다. 생성된 `equals`, `hashCode`, `toString`이 연관관계 순환 참조나 민감 정보 노출을 일으키지 않는지 확인한다.
- Enum에서도 필드 할당만 하는 생성자는 Lombok을 사용할 수 있다. 검증이나 초기화가 필요하면 명시적 생성자를 작성한다. 객체 생성은 단순 생성자를 우선하고, 생성 의도나 초기화 규칙을 표현할 때 정적 팩토리를 쓴다. 복잡한 객체의 인자와 선택값을 더 명확하게 드러낼 때 Builder를 사용한다.

### 오류 처리와 로깅 기본값

- 지속 개발하는 Spring 웹 애플리케이션에서 공통 오류 계약이 필요하면 `@RestControllerAdvice` 기반 공통 예외 처리기를 둔다. `global/exception`에 `GlobalExceptionHandler`, `record` 기반 `ErrorResponse`, HTTP 상태·서비스 오류 코드·기본 메시지를 가진 `ErrorCode` Enum, 이를 보유하는 `RuntimeException` 하위 타입 `BusinessException`을 기본으로 구성한다. 공통 Enum의 규모가 커지고 소유·변경 경계가 뚜렷해지면 도메인별 분리를 검토한다.
- 예상 가능한 비즈니스 실패는 `ErrorCode`를 담은 `BusinessException`으로 표현하고 시스템 장애와 구분한다. 일반적인 `BusinessException`과 그 하위 타입은 `@ExceptionHandler(BusinessException.class)`로 선언한 하나의 공통 핸들러에서 처리하는 것을 기본으로 한다. `@ExceptionHandler`에는 처리 대상 예외 클래스를 명시한다.
- 공통 예외 처리기는 `ResponseEntityExceptionHandler`를 상속하지 않고 `public` `@RestControllerAdvice` 클래스에 `@ExceptionHandler` 메서드를 직접 선언하는 구성을 기본으로 한다. 메서드는 `public`으로 두고 `handleBusinessException()`처럼 처리 책임이 드러나는 이름을 쓴다. 일반 오류 응답은 메서드에서 `ErrorCode`에 정의된 HTTP 상태와 `ErrorResponse` 본문으로 `ResponseEntity<ErrorResponse>`를 직접 구성해 반환한다. 별도 처리가 필요한 예외는 계약에 맞는 반환 방식을 사용하거나 별도 핸들러를 둘 수 있다. 프레임워크 예외를 일괄 변환하는 등 설계상 이점이 있으면 `ResponseEntityExceptionHandler` 상속이나 응답 조립·공통 처리 메서드 추출을 사용할 수 있다. 상속하면 오버라이드한 훅은 상위 시그니처와 가시성을 따르고, 직접 선언한 메서드 이름은 `handleException`·`handleExceptionInternal` 같은 상위 훅과 겹치지 않게 한다.
- 고유한 의미나 처리 방식이 있는 예외는 해당 도메인에 두고, 공통 처리가 필요하면 `BusinessException`을 상속한다. Controller, 공통 예외 처리기 또는 다른 Service에서 참조하는 도메인 예외는 코드 배치 기준에 따라 필요한 공개 범위를 가진 독립적인 최상위 클래스로 둔다. 구현 내부에서만 쓰는 예외는 중첩할 수 있다.
- 공통 오류 계약의 기본 형태는 일반 오류와 입력 검증 오류에 같은 응답 구조(`ErrorResponse`)를 쓰는 것이다. 필드별 검증 오류 등 추가 정보는 선택 필드로 표현하고, 외부 계약이나 프로토콜이 별도 형식을 요구하면 그 형식을 적용한다.
- 파라미터 기반 로깅을 사용하고 Lombok을 사용하면 `@Slf4j`를 활용한다. 로그 메시지는 영어를 기본으로 하고 주요 비즈니스 이벤트, 운영 상태의 변화와 시스템 실패를 영향에 맞는 레벨로 기록한다. 원인 분석이 필요한 예외는 스택 트레이스와 필요한 식별자·실행 맥락을 남긴다. 같은 예외의 중복 기록, 민감 정보 노출과 기계적인 메서드 시작·종료 기록을 피한다. MDC, 요청 추적, 구조화된 로그는 운영 요구가 생길 때 도입한다.

### Spring Security 기본값

- Spring Security 설정은 `global/config/SecurityConfig.java`에서 관리하고 Servlet 스택에서는 `SecurityFilterChain` Bean과 Lambda DSL을 기본으로 사용한다. 인증·인가 인프라는 `global/security`에 배치하고 Filter·Handler·Principal 하위 패키지와 별도 설정은 실제 책임이 생길 때 나눈다. 로그인·로그아웃·토큰 갱신의 비즈니스 유스케이스는 해당 도메인에서 관리한다. 세션·JWT 등 인증 방식은 프로젝트에 맞게 선택한다.

### Entity와 Auditing 기본값

- 연관관계는 실제 탐색 요구를 기준으로 두고 지연 로딩을 우선 검토한다. 양방향 탐색이 필요한 경우에 양방향 매핑을 둔다. `Cascade`와 `orphanRemoval`은 객체의 생명주기 관계에 맞춰 선택한다.
- 생성·수정 시각의 공통 관리가 필요하면 `global/entity`에 `createdAt`을 갖는 `BaseEntity`와 필요에 따라 `updatedAt`을 추가한 `BaseUpdatableEntity extends BaseEntity`를 둔다. `@MappedSuperclass`와 Spring Data JPA Auditing을 사용하고, 시각은 `Instant`를 우선한다. `JpaAuditingConfig`에서 활성화하며 생성 시각은 이후 변경되지 않도록 한다. 벌크 업데이트와 직접 SQL은 Auditing 자동 적용을 전제로 하지 말고 필요한 시각 갱신을 쓰기 경로에서 명시한다.
- ID는 Entity마다 선언하고 확립된 공통 식별자 전략이 있을 때 공통화를 허용한다. `UUID`, `Long` 등 ID 타입은 프로젝트 요구에 맞춰 선택한다. 삭제 시각, 낙관적 락 버전, 작성자 등은 실제 요구가 생길 때 도입한다.

### Service와 트랜잭션 기본값

- 구체 Service 클래스를 우선한다. 교체 가능한 구현이나 소비자와의 분리된 경계처럼 설계상 이점이 있을 때 인터페이스를 둔다. Service는 유스케이스, 객체 간 협력과 트랜잭션 경계를 맡기고 Entity 상태 변경은 도메인 메서드에 위임한다. 책임, 변경 이유, 의존성과 트랜잭션 경계를 기준으로 Service를 나눈다.

### Repository와 조회

- JPA 프로젝트의 데이터 접근은 Spring Data JPA를 활용한다. 단순 조회는 Query Method, 조회 조건·집계를 명시할 때는 JPQL을 우선한다. 복잡한 동적 조회에 QueryDSL 도입 효과가 있을 때 사용하고, DB 전용 기능이나 SQL 최적화가 필요하면 Native Query를 검토한다.
- 복잡한 조회를 분리할 때는 `UserRepository`가 `UserRepositoryCustom`을 확장하고 `UserRepositoryCustomImpl`이 해당 Fragment 인터페이스를 구현하는 구조를 사용한다. 구현 접미사는 프로젝트의 Spring Data 설정과 맞춘다.
- 단건 부재를 표현할 때 `Optional`, 존재 여부에 `existsBy`, 개수에 `countBy`를 목적에 맞게 사용한다. 전체 건수가 필요한 경우 `Page`, 다음 페이지 여부가 필요한 경우 `Slice`, 정렬 키를 기준으로 이어 읽을 때는 Cursor 페이지네이션을 검토한다.

### 테스트 기본값

- 특정 클래스나 도메인을 검증하는 테스트는 운영 코드에 대응하는 테스트 패키지에 둔다. 여러 도메인의 연동이나 애플리케이션 전체를 검증하는 통합 테스트는 검증 책임이 드러나는 별도 패키지나 기존 통합 테스트 소스 세트에 둔다.
- JUnit을 사용하고 필요한 테스트 대역에는 Mockito, 단언에는 AssertJ를 활용한다. 테스트 클래스는 `대상클래스명Test`로 명명하고 여러 사례는 `@Nested`로 메서드·기능별 그룹을 구성한다. `@DisplayName`은 한국어, 메서드명은 상황과 기대 결과가 드러나는 영어로 작성한다. 본문은 Given-When-Then 흐름으로 읽히게 구성하고 AssertJ에도 코드 줄바꿈 관례를 적용한다.

### 빌드와 CI 기본값

- 신규 Spring 프로젝트의 빌드는 Gradle과 Groovy DSL을 기본으로 한다. Gradle Wrapper를 커밋하고 Java Toolchain을 사용한다. Spring Boot의 의존성 버전 관리를 우선하고 Java·Spring Boot 버전은 호환성과 요구사항에 맞게 정한다. 기존 Maven 프로젝트 등 확립된 빌드 도구의 전환은 별도 변경으로 다룬다.
- Spring 프로젝트의 기본 커버리지 도구로 JaCoCo를 도입하고 보고서를 생성한다. 커버리지는 검증 공백을 찾는 데 사용하고 판별력과 실제 검증 품질로 판단한다. 최소 커버리지 기준이나 Codecov는 프로젝트에서 명시적으로 필요할 때 도입한다.

### 애플리케이션 설정 기본값

- 기본 파일은 `application.yaml`로 두고 공통값과 Profile별 차이를 분리한다. `application-local.yaml`, `application-prod.yaml`, `application-test.yaml` 등은 실제 환경에 필요한 경우에 만들고 공통값을 중복하지 않는다. 활성 Profile은 실행 환경에서 지정하고 민감 정보는 환경 변수 또는 비밀 관리 시스템으로 주입한다. 주입 절차는 [환경 변수와 비밀값](infrastructure.md#환경-변수와-비밀값)을 적용한다.
- JPA 웹 애플리케이션은 Open Session In View 비활성화(`spring.jpa.open-in-view=false`)를 기본으로 하고 필요한 연관 데이터는 트랜잭션 경계 안에서 조회한다. 지속해서 바뀌는 관계형 DB 스키마에는 Flyway를 우선하며, Hibernate와 함께 쓰면 `spring.jpa.hibernate.ddl-auto=validate`를 기본으로 한다. 지속 개발·운영 환경에서는 `ddl-auto: update`를 피하고 테스트 DB와 운영 DB를 분리한다.

## 판단·검증 기준

### HTTP 응답과 DTO·입력 검증

- Controller는 HTTP 요청 바인딩, 형식 검증, 오류 변환, 응답 직렬화를 담당한다. 유스케이스 판단과 트랜잭션은 Service에, Entity 자체의 상태 전이와 불변 조건은 Entity에 둔다. HTTP 상태·헤더·오류 본문을 실제 요청으로 계약과 대조한다. API와 저장·로딩 모델의 변경 이유가 다르면 경계에서 변환한다.
- 필수값·형식·길이·범위는 Request DTO에 Jakarta Bean Validation 제약을 선언하고 `@Valid`로 검증한다. Controller는 선언적 검증을 우선하고, 기본 제약으로 표현하기 어려운 규칙에 커스텀 어노테이션을 검토한다. 검증 실패의 응답은 [오류 처리와 로깅](#오류-처리와-로깅)의 공통 오류 계약을 따른다.
- 비즈니스 규칙과 상태는 Service와 Entity에서 검증하고, `UNIQUE`, `NOT NULL`, `FK` 등 최종 무결성은 DB 제약으로 보장한다. 동시 요청에서 애플리케이션 사전 검증을 모두 통과해도 무결성이 유지되는지 확인한다. 제약·경합 검토에는 [Database](database.md)를 적용한다.

### Lombok과 객체 생성

- `@Configuration`의 여러 Bean이 공유하는 의존성은 생성자로 주입하고, 한 Bean에서만 쓰는 의존성은 `@Bean` 메서드의 파라미터 주입을 우선 검토한다. 같은 설정 클래스가 생성하는 Bean을 그 클래스의 생성자로 주입해 순환 의존성을 만들지 않는다.

### 오류 처리와 로깅

- 기존 앱에서 오류 처리를 공통화할 때는 현재 응답 계약을 보존한다. 계약을 변경할 때는 호환성과 소비자 영향을 확인하고 영향을 받는 실제 연동 경로에서 검증한다. 오류 응답의 내부 메시지와 민감 정보는 [Engineering Knowledge](../engineering-knowledge.md#외부-입력의-해석-경계와-민감정보-노출)의 공개 범위 기준을 따른다.
- 공통 예외 처리기를 구성·변경할 때 프레임워크 MVC 예외(바인딩·본문 오류, 404, 405, 415 등)는 합의된 오류 계약에 맞게 변환한다. 계약이 달리 정하지 않는 한 HTTP 상태와 `Allow`·`Accept` 같은 필요한 헤더를 보존한다. 예상하지 못한 예외를 받는 일반 핸들러가 프레임워크 예외나 [Spring Security](#spring-security)의 인증·인가 예외를 500 응답으로 바꾸지 않게 한다. 이 동작은 요청 단위 테스트로 상태·헤더·본문을 확인한다.

### Spring Security

- CSRF 보호 변경은 자격 증명 전달 방식과 브라우저 요청 경계를 확인한 뒤 필요한 범위에서만 적용한다. CORS와 세션 정책은 실제 인증 방식과 연동 환경에 맞춘다.
- 실제로 적용되는 URL 접근 정책과 Service 수준의 자원 권한·소유권을 각각 검증한다. Servlet 스택에서 메서드 수준 선언이 필요하면 `@EnableMethodSecurity`와 `@PreAuthorize`를 사용한다. WebFlux에서는 `SecurityWebFilterChain`을 사용하고 필요에 따라 `@EnableReactiveMethodSecurity`를 적용한다. 권한·세션·토큰과 허용·거부 검증에는 [Engineering Knowledge](../engineering-knowledge.md#인증세션-검증)를 적용한다.
- 인증·인가 실패는 웹 스택과 인증 방식에 맞는 경로로 처리한다. Servlet 스택에서 실패 응답을 커스터마이징할 때는 `AuthenticationEntryPoint`와 `AccessDeniedHandler`를 표준 확장 지점으로 활용할 수 있다. WebFlux에서는 필요에 따라 리액티브 오류 처리 API를 활용한다. 응답을 조정할 때는 프로토콜이 요구하는 HTTP 상태 코드와 헤더를 보존하고, API 오류 응답 계약을 유지한다.

### Entity와 Auditing

- Entity는 자신의 상태와 불변 조건을 관리한다. `lock()`, `unlock()`, `changeName()`처럼 의미 있는 변경 메서드에 규칙을 둔다. Repository 조회나 외부 시스템 호출은 Service 등 호출 경계에서 수행한다. 복잡한 도메인 모델이나 DDD 구조는 도메인 요구가 정당화하는 범위에서 적용한다.

### Service와 트랜잭션

- 조회 중심 JPA Service는 클래스에 `@Transactional(readOnly = true)`를 두고 변경 메서드에 `@Transactional`을 선언하는 방식을 활용한다. DB를 사용하지 않는 독립 흐름에는 별도 트랜잭션을 열지 않는다. 외부 API 호출은 DB 트랜잭션 밖에 두는 것을 우선하고, 트랜잭션 안에 둬야 한다면 일관성 요구와 실패 시 부수효과를 확인한다. 관리 상태 Entity의 변경은 변경 감지를 활용하고 이 경로에 불필요한 `save()`를 추가하지 않는다.

### 테스트

- Entity는 순수 JUnit, Service는 필요 시 Mockito로 검증한다. MVC Controller 계약은 MockMvc와 적절한 슬라이스 테스트, Repository와 실제 DB·Redis 연동은 필요 시 Testcontainers, 앱 전체의 조립·연동은 `@SpringBootTest`를 활용한다. 검증 대상에 필요한 Spring Context만 로드한다.
- `@BeforeEach`와 Fixture는 실질적인 공통 초기화나 재사용이 있을 때 쓰고 테스트 간 변경 가능한 상태를 공유하지 않는다. 테스트의 판별력, 경계값, 실패 경로, 독립성은 [테스트 설계와 구현](../../.agents/skills/engineering/verification/references/test-design.md)을 적용한다.

### 빌드와 CI

- 신규 프로젝트 초기 구축에서 CI와 기본 품질 환경을 마련한다. PR에는 빌드, 자동화 테스트, 코드 포맷 등 필수 검사를 실행하고, 실패 시 병합을 차단한다. 구축은 [Implementation](../../.agents/skills/engineering/implementation/SKILL.md), 검사 배치와 강제는 [Quality Engineering](../../.agents/skills/engineering/quality-engineering/SKILL.md), CI 실행 환경은 [인프라 관례](infrastructure.md)를 적용한다.

### 애플리케이션 설정

- 관련 값은 `@ConfigurationProperties`로 묶고 필수값 누락은 검증을 통해 기동 시 실패시킨다. 단순한 단일 설정에는 프로젝트의 기존 바인딩 방식을 활용한다.

### 실행 환경·트랜잭션과 조회

- 패키지를 옮길 때는 컴포넌트·엔티티·리포지토리 스캔 범위와 패키지의 공개 범위를 확인한다.
- 빌드 래퍼, Java 도구 체인, 해석된 Spring 의존성과 활성 프로필을 확인한다. 요청을 처리하는 웹 스택과 실제 등록된 빈을 파악하고 해당 버전의 공식 문서에서 구성과 기본값을 확인한다.
- 트랜잭션은 함께 성공하거나 실패해야 하는 쓰기 범위에 둔다. 프록시 기반 구성에서는 호출이 프록시를 거치는지, 롤백 규칙과 실행 컨텍스트가 의도와 같은지 확인한다. DB 롤백 뒤에도 남는 외부 부수효과를 확인하고 커밋과 외부 호출의 순서를 정한다.
- ORM을 사용하면 연관 조회·지연 로딩·페이지네이션의 실제 SQL과 쿼리 수를 확인한다. 매핑이나 트랜잭션을 바꿀 때는 영속성 컨텍스트가 닫히거나 실제 커밋된 뒤의 결과까지 살핀다. 입력 크기별 쿼리 수와 결정적 정렬·페이지 경계는 [Engineering Knowledge](../engineering-knowledge.md#반복-조회n1와-목록-처리)를 따른다.
- 바인딩·빈·필터·DB 구성이 실제로 활성화되는 조건을 확인한다. 테스트용 프로필에서 달라지는 설정이 관찰 결과에 어떤 영향을 주는지 살핀다.

### 이벤트·비동기·캐시

- 이벤트 발행과 리스너 실행이 같은 스레드·트랜잭션에서 이루어지는지 확인한다. 트랜잭션 연동 리스너는 실행 단계와 트랜잭션이 없을 때의 동작을 확인한다. 커밋 후 쓰기는 별도 트랜잭션 경계를 두고, 커밋 이후에도 전달 보장이 필요하면 트랜잭셔널 아웃박스처럼 전달할 이벤트를 영속화하는 방법을 검토한다.
- 비동기 처리는 실제 프록시 경유, 실행기 선택, 작업 거부와 예외 전달 경로를 확인한다. 호출 스레드의 트랜잭션과 컨텍스트가 작업 스레드에 자동으로 이어진다고 가정하지 않는다. 재시도가 필요하면 중복 처리와 순서 변경이 데이터에 미치는 영향을 살핀다.
- 메서드 성공과 DB 커밋 사이에 캐시가 바뀔 수 있으므로 어드바이스 순서와 캐시의 트랜잭션 연동을 확인한다. 롤백·동시 갱신·무효화 실패 시 오래된 값의 허용 범위와 복구는 [Engineering Knowledge](../engineering-knowledge.md#캐시-범위와-무효화)를 적용한다.
