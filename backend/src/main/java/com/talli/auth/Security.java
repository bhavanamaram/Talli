package com.talli.auth;

import org.springframework.context.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;

@Configuration
class Security {

  @Bean
  SecurityFilterChain chain(
    HttpSecurity http,
    @org.springframework.beans.factory.annotation.Value(
      "${APP_ORIGIN:http://127.0.0.1:5187}"
    ) String origin
  ) throws Exception {
    return http
      .authorizeHttpRequests(a ->
        a
          .requestMatchers("/api/v1/health", "/error", "/", "/index.html", "/campus.svg", "/assets/**", "/examples/**")
          .permitAll()
          .anyRequest()
          .authenticated()
      )
      .exceptionHandling(e ->
        e.authenticationEntryPoint(
          new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)
        )
      )
      .oauth2Login(o ->
        o
          .defaultSuccessUrl(origin + "/", true)
          .failureUrl(origin + "/?failed=1")
      )
      .logout(l ->
        l
          .logoutUrl("/api/v1/logout")
          .logoutSuccessHandler((req, res, auth) -> res.setStatus(204))
      )
      .build();
  }
}
