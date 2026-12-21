FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /build
COPY pom.xml ./
RUN mvn dependency:go-offline -B
COPY src ./src
RUN mvn package -DskipTests -B
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S sunrise && adduser -S sunrise -G sunrise
WORKDIR /app
COPY --from=backend /build/target/*.jar /app/app.jar
USER sunrise
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65","-jar","/app/app.jar"]
