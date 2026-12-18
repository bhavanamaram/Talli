package com.talli.common;

import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
@Profile("cloud")
class CloudSettings {

  CloudSettings(Environment env) {
    for (String key : new String[] {
      "TALLI_BUCKET",
      "TALLI_QUEUE",
      "TALLI_DLQ",
      "APP_ORIGIN",
      "OIDC_ISSUER",
      "DB_URL",
      "POSTGRES_USER",
    }) {
      String value = env.getRequiredProperty(key);
      if (
        value.isBlank() ||
        (!key.equals("TALLI_BUCKET") &&
          !key.equals("DB_URL") &&
          !key.equals("POSTGRES_USER") &&
          !value.startsWith("https://"))
      ) throw new IllegalArgumentException("Invalid " + key);
    }
  }
}
