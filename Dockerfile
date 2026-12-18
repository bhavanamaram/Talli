FROM node:24-bookworm-slim AS ui
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY backend/pom.xml .
COPY backend/src ./src
COPY --from=ui /web/dist ./src/main/resources/static
RUN mvn -B -DskipTests package
ADD --checksum=sha256:90a6f1a7978a1b1b096dca6c57511ca48d3b8cf052f8e704baf358f34ea2f21b https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /build/rds.pem
RUN chmod 444 /build/rds.pem

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/rds.pem .
COPY --from=build /build/target/talli-*.jar app.jar
USER 10001
EXPOSE 8093
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65","-jar","/app/app.jar"]
